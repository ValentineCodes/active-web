'use client';

import {
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Drawer } from 'vaul';

import { Checkbox } from '@/components/ui/Checkbox';
import { IonIcon } from '@/components/ui/IonIcon';
import { SkeletonBlock } from '@/components/ui/Skeleton';
import { SheetFloatingMenuBranch } from '@/components/ui/SheetFloatingMenuBranch';
import { VaulSheet } from '@/components/ui/VaulSheet';
import { ionIcons } from '@/components/ui/ion-icons';
import { zIndex } from '@/design-system/layout';
import {
  homeFeedShowsOnlyGists,
  type HomeFeedFilterState,
  type HomeFeedSortMode,
} from '@/features/home/home-feed-filter';
import { useTagCatalogue, type RequestTag } from '@/features/requests/tags';
import { cn } from '@/lib/cn';
import { useColors } from '@/theme/ThemeProvider';

const SORT_OPTIONS: { value: HomeFeedSortMode; label: string }[] = [
  { value: 'latest', label: 'Latest' },
  { value: 'nearest', label: 'Nearest' },
];

/** Portaled services menu search row — keeps scroll panel max-height in sync. */
const SERVICE_MENU_SEARCH_BAR_HEIGHT = 48;

type OpenMenu = 'sort' | 'services' | null;

type MenuLayout = {
  top: number;
  left: number;
  right: number;
  width: number;
  maxHeight: number;
  fitContent: boolean;
};

type Props = {
  open: boolean;
  filter: HomeFeedFilterState;
  onClose: () => void;
  onApply: (next: HomeFeedFilterState) => void;
};

function servicesSummary(selected: RequestTag[]): string {
  if (selected.length === 0) return 'All';
  if (selected.length === 1) return selected[0]?.name ?? 'All';
  return `${selected.length} selected`;
}

function sortLabel(mode: HomeFeedSortMode): string {
  return SORT_OPTIONS.find((option) => option.value === mode)?.label ?? 'Latest';
}

export function HomeFeedFilterSheet({ open, filter, onClose, onApply }: Props) {
  const catalogue = useTagCatalogue();
  const [draft, setDraft] = useState<HomeFeedFilterState>(filter);
  const [openMenu, setOpenMenu] = useState<OpenMenu>(null);
  const [serviceSearchQuery, setServiceSearchQuery] = useState('');
  const servicesSearchInputId = useId();

  useEffect(() => {
    if (!open) return;
    setDraft(filter);
    setOpenMenu(null);
    setServiceSearchQuery('');
  }, [filter, open]);

  useEffect(() => {
    if (openMenu !== 'services') setServiceSearchQuery('');
  }, [openMenu]);

  const serviceTags = useMemo(() => {
    const tags = [...(catalogue.data ?? [])];
    tags.sort((a, b) => a.name.localeCompare(b.name));
    return tags;
  }, [catalogue.data]);

  const filteredServiceTags = useMemo(() => {
    const query = serviceSearchQuery.trim().toLowerCase();
    if (!query) return serviceTags;
    return serviceTags.filter((tag) => tag.name.toLowerCase().includes(query));
  }, [serviceSearchQuery, serviceTags]);

  const onlyGists = homeFeedShowsOnlyGists(draft);

  useEffect(() => {
    if (onlyGists && openMenu === 'services') setOpenMenu(null);
  }, [onlyGists, openMenu]);

  const patch = (partial: Partial<HomeFeedFilterState>) => setDraft((prev) => ({ ...prev, ...partial }));

  const toggleService = (tag: RequestTag) => {
    setDraft((prev) => {
      const selected = prev.selectedServices;
      const exists = selected.some((item) => item.id === tag.id);
      return {
        ...prev,
        selectedServices: exists
          ? selected.filter((item) => item.id !== tag.id)
          : [...selected, tag],
      };
    });
  };

  return (
    <VaulSheet
      open={open}
      onClose={onClose}
      tall
      className="border-white/10 bg-canvas"
      contentClassName="pb-[max(1rem,env(safe-area-inset-bottom))]"
    >
      <Drawer.Title className="sr-only">Home feed filters</Drawer.Title>

      <HomeFeedFilterSelect
        label="Sort by"
        valueLabel={sortLabel(draft.sort)}
        open={openMenu === 'sort'}
        onOpenChange={(next) => setOpenMenu(next ? 'sort' : null)}
        sheetOpen={open}
        menuFitContent
      >
        <ul className="py-1" role="listbox">
          {SORT_OPTIONS.map((option) => {
            const selected = draft.sort === option.value;
            return (
              <li key={option.value}>
                <FilterMenuOption
                  label={option.label}
                  selected={selected}
                  onSelect={() => {
                    patch({ sort: option.value });
                    setOpenMenu(null);
                  }}
                />
              </li>
            );
          })}
        </ul>
      </HomeFeedFilterSelect>

      <section className="py-4">
        <div className="flex flex-row flex-wrap gap-6">
          <ShowTypeCheckbox
            label="Requests"
            checked={draft.showRequests}
            onChange={(showRequests) => {
              if (!showRequests && !draft.showProjects && !draft.showGists) return;
              patch({ showRequests });
            }}
          />
          <ShowTypeCheckbox
            label="Projects"
            checked={draft.showProjects}
            onChange={(showProjects) => {
              if (!showProjects && !draft.showRequests && !draft.showGists) return;
              patch({ showProjects });
            }}
          />
          <ShowTypeCheckbox
            label="Gists"
            checked={draft.showGists}
            onChange={(showGists) => {
              if (!showGists && !draft.showRequests && !draft.showProjects) return;
              patch({
                showGists,
                ...(showGists && !draft.showRequests && !draft.showProjects
                  ? { selectedServices: [] }
                  : {}),
              });
            }}
          />
        </div>
      </section>

      {!onlyGists ? (
      <HomeFeedFilterSelect
        label="Services"
        valueLabel={servicesSummary(draft.selectedServices)}
        open={openMenu === 'services'}
        onOpenChange={(next) => setOpenMenu(next ? 'services' : null)}
        sheetOpen={open}
        menuScrollable
        menuHeader={
          <ServicesMenuSearch
            inputId={servicesSearchInputId}
            value={serviceSearchQuery}
            onChange={setServiceSearchQuery}
          />
        }
        menuHeaderHeight={SERVICE_MENU_SEARCH_BAR_HEIGHT}
      >
        {catalogue.isLoading ? (
          <div className="flex flex-col gap-2 p-3">
            <SkeletonBlock className="h-10 w-full rounded-xl" />
            <SkeletonBlock className="h-10 w-full rounded-xl" />
          </div>
        ) : catalogue.isError ? (
          <p className="p-4 text-sm text-muted">Could not load services.</p>
        ) : (
          <ul className="py-1" role="listbox">
            <li>
              <FilterMenuOption
                label="All"
                selected={draft.selectedServices.length === 0}
                leading={<Checkbox readOnly checked={draft.selectedServices.length === 0} aria-hidden />}
                onSelect={() => patch({ selectedServices: [] })}
              />
            </li>
            {filteredServiceTags.map((tag) => {
              const checked = draft.selectedServices.some((item) => item.id === tag.id);
              return (
                <li key={tag.id}>
                  <FilterMenuOption
                    label={tag.name}
                    selected={checked}
                    leading={<Checkbox readOnly checked={checked} aria-hidden />}
                    onSelect={() => toggleService(tag)}
                  />
                </li>
              );
            })}
            {filteredServiceTags.length === 0 && serviceSearchQuery.trim() ? (
              <li className="px-4 py-3 text-sm text-muted">No matching services.</li>
            ) : null}
          </ul>
        )}
      </HomeFeedFilterSelect>
      ) : null}

      <button
        type="button"
        className="mt-4 block w-full py-1 text-center text-base font-semibold text-active active:opacity-80"
        onClick={() => {
          const next = onlyGists ? { ...draft, selectedServices: [] } : draft;
          onApply(next);
        }}
      >
        Apply filters
      </button>
    </VaulSheet>
  );
}

function HomeFeedFilterSelect({
  label,
  valueLabel,
  open,
  onOpenChange,
  sheetOpen,
  children,
  menuScrollable = false,
  menuFitContent = false,
  menuHeader,
  menuHeaderHeight = 0,
}: {
  label: string;
  valueLabel: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  sheetOpen: boolean;
  children: ReactNode;
  /** Long option lists scroll inside the portaled panel (explicit max-height). */
  menuScrollable?: boolean;
  /** Dropdown panel sizes to options (narrow), aligned to trigger end. */
  menuFitContent?: boolean;
  /** Sticky row above a scrollable menu (e.g. services search). */
  menuHeader?: ReactNode;
  menuHeaderHeight?: number;
}) {
  const colors = useColors();
  const menuId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const [menuLayout, setMenuLayout] = useState<MenuLayout | null>(null);

  const updateMenuLayout = () => {
    const trigger = triggerRef.current;
    if (!trigger) {
      setMenuLayout(null);
      return;
    }

    const rect = trigger.getBoundingClientRect();
    const margin = 8;
    const spaceBelow = window.innerHeight - rect.bottom - margin;
    const spaceAbove = rect.top - margin;
    const preferBelow = spaceBelow >= 120 || spaceBelow >= spaceAbove;
    const maxHeight = Math.min(280, preferBelow ? spaceBelow : spaceAbove);
    const top = preferBelow ? rect.bottom + 4 : Math.max(margin, rect.top - maxHeight - 4);

    setMenuLayout({
      top,
      left: rect.left,
      right: rect.right,
      width: rect.width,
      maxHeight,
      fitContent: menuFitContent,
    });
  };

  useLayoutEffect(() => {
    if (!open || !sheetOpen) {
      setMenuLayout(null);
      return;
    }

    updateMenuLayout();

    const onResize = () => updateMenuLayout();
    window.addEventListener('resize', onResize);

    return () => {
      window.removeEventListener('resize', onResize);
    };
  }, [menuFitContent, open, sheetOpen, valueLabel]);

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (rootRef.current?.contains(target)) return;
      if (menuRef.current?.contains(target)) return;
      onOpenChange(false);
    };

    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [open, onOpenChange]);

  const scrollPanelMaxHeight =
    menuLayout && menuScrollable
      ? Math.max(120, menuLayout.maxHeight - menuHeaderHeight)
      : undefined;

  const menuBody =
    menuScrollable && scrollPanelMaxHeight != null ? (
      <FilterMenuScrollPanel maxHeight={scrollPanelMaxHeight}>{children}</FilterMenuScrollPanel>
    ) : (
      children
    );

  const menuContent = (
    <>
      {menuHeader}
      {menuBody}
    </>
  );

  const menuPortal =
    open && menuLayout && typeof document !== 'undefined'
      ? createPortal(
          <SheetFloatingMenuBranch
            ref={menuRef}
            id={menuId}
            data-sheet-floating-menu
            data-vaul-no-drag=""
            style={{
              position: 'fixed',
              top: menuLayout.top,
              zIndex: zIndex.sheetElevated + 1,
              ...(menuLayout.fitContent
                ? {
                    left: 'auto',
                    right: window.innerWidth - menuLayout.right,
                    width: 'max-content',
                    minWidth: '8.5rem',
                  }
                : {
                    left: menuLayout.left,
                    width: menuLayout.width,
                  }),
            }}
            className="pointer-events-auto overflow-hidden rounded-2xl border border-white/10 bg-elevated shadow-raised"
            onPointerDown={(event) => event.stopPropagation()}
          >
            {menuContent}
          </SheetFloatingMenuBranch>,
          document.body,
        )
      : null;

  const valueChevron = (
    <IonIcon
      icon={ionIcons['chevron-forward']}
      size={16}
      color={colors.muted}
      className={cn('shrink-0 transition-transform duration-200', open && 'rotate-90')}
    />
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => onOpenChange(!open)}
        className="flex w-full flex-row items-center justify-between gap-4 py-4 text-left active:opacity-90"
      >
        <span className="text-sm font-semibold text-ink">{label}</span>
        <span className="flex min-w-0 flex-row items-center gap-1.5">
          <span className="truncate text-sm font-medium text-muted">{valueLabel}</span>
          {valueChevron}
        </span>
      </button>
      {menuPortal}
    </div>
  );
}

function FilterMenuScrollPanel({
  maxHeight,
  children,
}: {
  maxHeight: number;
  children: ReactNode;
}) {
  return (
    <div
      data-vaul-no-drag=""
      className="overflow-y-auto overscroll-contain [-webkit-overflow-scrolling:touch] [touch-action:pan-y]"
      style={{ maxHeight }}
      onTouchStart={(event) => event.stopPropagation()}
      onTouchMove={(event) => event.stopPropagation()}
    >
      {children}
    </div>
  );
}

function FilterMenuOption({
  label,
  selected,
  onSelect,
  leading,
}: {
  label: string;
  selected: boolean;
  onSelect: () => void;
  leading?: ReactNode;
}) {
  const colors = useColors();

  return (
    <button
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onSelect}
      className="flex w-full flex-row items-center gap-3 px-4 py-3 text-left active:bg-white/5"
    >
      {leading ?? (
        <span className="flex h-5 w-5 shrink-0 items-center justify-center">
          {selected ? (
            <IonIcon icon={ionIcons['checkmark-circle']} size={20} color={colors.active} />
          ) : null}
        </span>
      )}
      <span
        className={cn(
          'min-w-0 whitespace-nowrap text-sm',
          selected ? 'font-semibold text-ink' : 'font-medium text-ink',
        )}
      >
        {label}
      </span>
    </button>
  );
}

function ShowTypeCheckbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer flex-row items-center gap-2.5">
      <Checkbox checked={checked} onCheckedChange={onChange} />
      <span className="text-sm font-medium text-ink">{label}</span>
    </label>
  );
}

function ServicesMenuSearch({
  inputId,
  value,
  onChange,
}: {
  inputId: string;
  value: string;
  onChange: (next: string) => void;
}) {
  const colors = useColors();

  return (
    <div
      className="flex flex-row items-center gap-2 border-b border-white/10 px-3"
      style={{ height: SERVICE_MENU_SEARCH_BAR_HEIGHT }}
      data-vaul-no-drag=""
      onPointerDown={(event) => event.stopPropagation()}
    >
      <IonIcon icon={ionIcons['search-outline']} size={18} color={colors.muted} className="shrink-0" />
      <input
        id={inputId}
        type="search"
        enterKeyHint="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder="Search services"
        autoComplete="off"
        autoCorrect="off"
        className="min-w-0 flex-1 bg-transparent text-sm text-ink outline-none placeholder:text-muted"
        onKeyDown={(event) => event.stopPropagation()}
      />
      {value.length > 0 ? (
        <button
          type="button"
          aria-label="Clear search"
          className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full active:opacity-70"
          onPointerDown={(event) => event.stopPropagation()}
          onClick={() => onChange('')}
        >
          <IonIcon icon={ionIcons.close} size={18} color={colors.muted} />
        </button>
      ) : null}
    </div>
  );
}