'use client';

import type { JSONContent } from '@tiptap/core';

import { cn } from '@/lib/cn';

function renderParagraph(content: JSONContent[] | undefined, key: number) {
  if (!content?.length) {
    return <p key={key} className="min-h-6" />;
  }
  return (
    <p key={key} className="whitespace-pre-wrap text-base leading-7 text-ink">
      {content.map((inline, index) => {
        if (inline.type !== 'text' || typeof inline.text !== 'string') return null;
        return <span key={index}>{inline.text}</span>;
      })}
    </p>
  );
}

function renderImage(attrs: Record<string, unknown> | undefined, key: number) {
  const uri = typeof attrs?.localPreviewUri === 'string' ? attrs.localPreviewUri : null;
  const alt = typeof attrs?.alt === 'string' ? attrs.alt : '';
  if (!uri) {
    return (
      <div
        key={key}
        className="flex aspect-video w-full items-center justify-center rounded-2xl bg-surface text-sm text-muted"
      >
        Image unavailable
      </div>
    );
  }
  return (
    <img
      key={key}
      src={uri}
      alt={alt}
      className="w-full rounded-2xl object-contain"
      loading="lazy"
    />
  );
}

function renderVideo(attrs: Record<string, unknown> | undefined, key: number) {
  const uri = typeof attrs?.localPreviewUri === 'string' ? attrs.localPreviewUri : null;
  const poster = typeof attrs?.posterUri === 'string' ? attrs.posterUri : undefined;
  if (!uri) {
    return (
      <div
        key={key}
        className="flex aspect-video w-full items-center justify-center rounded-2xl bg-surface text-sm text-muted"
      >
        Video unavailable
      </div>
    );
  }
  return (
    <video
      key={key}
      src={uri}
      poster={poster}
      controls
      playsInline
      preload="metadata"
      className="w-full rounded-2xl"
    />
  );
}

export function GistDocumentView({
  title,
  body,
  className,
  titleClassName,
}: {
  title: string;
  body: JSONContent;
  className?: string;
  titleClassName?: string;
}) {
  const blocks = body.type === 'doc' && Array.isArray(body.content) ? body.content : [];

  return (
    <article className={cn('flex flex-col gap-4 px-5 py-4', className)}>
      {title.trim() ? (
        <h1 className={cn('text-2xl font-bold leading-tight text-ink', titleClassName)}>{title}</h1>
      ) : null}
      <div className="flex flex-col gap-4">
        {blocks.map((block, index) => {
          if (!block || typeof block !== 'object') return null;
          const node = block as JSONContent;
          if (node.type === 'paragraph') {
            return renderParagraph(node.content, index);
          }
          if (node.type === 'gistImage') {
            return renderImage(node.attrs as Record<string, unknown> | undefined, index);
          }
          if (node.type === 'gistVideo') {
            return renderVideo(node.attrs as Record<string, unknown> | undefined, index);
          }
          return null;
        })}
      </div>
    </article>
  );
}