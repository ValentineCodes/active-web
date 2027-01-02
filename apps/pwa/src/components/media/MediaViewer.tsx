'use client';

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import {
  useInsideSheetMediaPortal,
  useSheetMediaPortalContext,
  useSheetMediaPortalHost,
} from '@/components/ui/SheetMediaPortalContext';
import { IonIcon } from '@/components/ui/IonIcon';
import { ionIcons } from '@/components/ui/ion-icons';
import { useAvatarUrl } from '@/features/profile/avatar-url';
import { useCatalogueMediaUrl } from '@/features/profile/catalogue-api';
import { useConversationAttachmentUrl } from '@/features/requests/conversation-attachment-url';
import { useRequestAttachmentCachedUri, useRequestAttachmentUrl } from '@/features/requests/request-attachment-url';
import { zIndex } from '@/design-system/layout';
import { cn } from '@/lib/cn';
import { videoFirstFrameSrc } from '@/lib/video-first-frame';

import type { MediaViewerItem } from './media-viewer-types';

const ITEM_DIVIDER_HEIGHT_PX = 15;
const VIDEO_BACKGROUND = '#000000';

function useResolvedMediaUri(item: MediaViewerItem): string | null {
  const storage = item.storage ?? 'catalogue';
  const catalogueUrl = useCatalogueMediaUrl(storage === 'catalogue' ? item.path : null);
  const avatarUrl = useAvatarUrl(storage === 'avatar' ? item.path : null);
  const conversationUrl = useConversationAttachmentUrl(
    storage === 'conversation' && item.path.length > 0 ? item.path : null,
  );
  const requestUrl = useRequestAttachmentUrl(storage === 'request' ? item.path : null);
  const requestCachedUri = useRequestAttachmentCachedUri(storage === 'request' ? item.path : null);

  if (item.uri) return item.uri;

  if (storage === 'conversation') {
    return (
      conversationUrl.data ??
      (item.localPreviewUri &&
      (conversationUrl.isPending || conversationUrl.isError || item.path.length === 0)
        ? item.localPreviewUri
        : null)
    );
  }
  if (storage === 'avatar') return avatarUrl.data ?? null;
  if (storage === 'request') return requestCachedUri ?? requestUrl.data ?? null;
  return catalogueUrl.data ?? null;
}

function MediaViewerStackedItem({
  item,
  onHeight,
  autoPlay,
}: {
  item: MediaViewerItem;
  /** The video that was tapped starts on its own. */
  autoPlay: boolean;
  onHeight: (height: number) => void;
}) {
  const resolvedUri = useResolvedMediaUri(item);
  // A video keeps its first source: swapping to the saved copy part way through restarts it,
  // and phones then refuse to play it again without another tap.
  const firstUriRef = useRef<string | null>(null);
  firstUriRef.current ??= resolvedUri;
  const mediaUri = item.kind === 'video' ? firstUriRef.current : resolvedUri;
  const ref = useRef<HTMLDivElement>(null);
  const isVideo = item.kind === 'video';

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node) return;
    const report = () => onHeight(node.getBoundingClientRect().height);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(node);
    return () => observer.disconnect();
  }, [mediaUri, onHeight, item.kind]);

  if (!mediaUri) {
    return (
      <div
        ref={ref}
        className="flex min-h-48 w-full items-center justify-center bg-surface"
        aria-busy="true"
      >
        <span
          className="h-6 w-6 animate-spin rounded-full border-2 border-subtle border-t-transparent"
          aria-label="Loading media"
        />
      </div>
    );
  }

  return (
    <div
      ref={ref}
      className={cn('w-full', isVideo ? 'bg-black' : 'bg-canvas')}
    >
      {item.kind === 'photo' ? (
        <img
          src={mediaUri}
          alt={item.accessibilityLabel ?? ''}
          className="mx-auto block h-auto w-full object-contain"
          decoding="async"
        />
      ) : (
        <video
          src={autoPlay ? mediaUri : videoFirstFrameSrc(mediaUri)}
          preload="metadata"
          autoPlay={autoPlay}
          controls
          playsInline
          className="mx-auto block w-full object-contain"
          style={{ backgroundColor: VIDEO_BACKGROUND }}
          aria-label={item.accessibilityLabel ?? 'Video'}
        />
      )}
    </div>
  );
}

function MediaViewerBody({
  items,
  initialIndex,
  onClose,
  layout = 'fullscreen',
}: {
  items: MediaViewerItem[];
  initialIndex: number;
  onClose: () => void;
  layout?: 'fullscreen' | 'sheet';
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const [itemHeights, setItemHeights] = useState<number[]>(() => items.map(() => 0));
  const [mounted, setMounted] = useState(false);

  const setItemHeight = useCallback((index: number, height: number) => {
    setItemHeights((prev) => {
      if (prev[index] === height) return prev;
      const next = [...prev];
      next[index] = height;
      return next;
    });
  }, []);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    if (layout === 'sheet') return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [layout]);

  useLayoutEffect(() => {
    if (initialIndex <= 0) return;
  const scrollEl = scrollRef.current;
  if (!scrollEl) return;

    let offset = 0;
    for (let i = 0; i < initialIndex; i++) {
      const h = itemHeights[i];
      if (!h) return;
      offset += h + ITEM_DIVIDER_HEIGHT_PX;
    }

    scrollEl.scrollTo({ top: offset, behavior: 'auto' });
  }, [initialIndex, itemHeights, mounted]);

  const shellClassName =
    layout === 'sheet'
      ? 'relative h-full w-full'
      : 'fixed inset-0';

  return (
    <div
      data-media-viewer=""
      className={cn(
        'pointer-events-auto flex flex-col bg-canvas pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]',
        shellClassName,
      )}
      style={layout === 'fullscreen' ? { zIndex: zIndex.mediaViewer } : undefined}
      onPointerDown={(event) => event.stopPropagation()}
      onTouchStart={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute right-4 top-[calc(env(safe-area-inset-top)+0.375rem)] z-10 flex size-11 items-center justify-center rounded-full bg-elevated text-ink ring-1 ring-hairline active:opacity-80"
        aria-label="Close"
      >
        <IonIcon icon={ionIcons.close} size={28} color="currentColor" />
      </button>

      <div
        ref={scrollRef}
        className={cn(
          'min-h-0 flex-1 overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch]',
          items.length === 1 ? 'flex flex-col justify-center' : 'pt-14',
        )}
        onTouchMove={(event) => event.stopPropagation()}
      >
        {items.map((item, index) => {
          const itemKey = item.id ?? `${item.storage ?? 'catalogue'}:${item.path}`;
          return (
            <Fragment key={itemKey}>
              {index > 0 ? (
                <div
                  className="w-full bg-surface"
                  style={{ height: ITEM_DIVIDER_HEIGHT_PX }}
                  aria-hidden
                />
              ) : null}
              <MediaViewerStackedItem
                item={item}
                autoPlay={index === initialIndex}
                onHeight={(height) => setItemHeight(index, height)}
              />
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}

export function MediaViewer({
  items,
  initialIndex,
  onClose,
}: {
  items: MediaViewerItem[];
  initialIndex: number;
  onClose: () => void;
}) {
  const sheetCtx = useSheetMediaPortalContext();
  const insideSheet = useInsideSheetMediaPortal();
  const sheetHost = useSheetMediaPortalHost();

  useLayoutEffect(() => {
    if (!insideSheet || items.length === 0 || !sheetCtx) return;
    sheetCtx.registerMediaViewer();
    return () => sheetCtx.unregisterMediaViewer();
  }, [insideSheet, items.length, sheetCtx]);

  if (items.length === 0) return null;
  if (insideSheet && !sheetHost) return null;

  const safeIndex = Math.min(Math.max(initialIndex, 0), items.length - 1);
  const layout = insideSheet ? 'sheet' : 'fullscreen';
  const portalNode = sheetHost ?? document.body;

  return createPortal(
    <MediaViewerBody
      items={items}
      initialIndex={safeIndex}
      onClose={onClose}
      layout={layout}
    />,
    portalNode,
  );
}