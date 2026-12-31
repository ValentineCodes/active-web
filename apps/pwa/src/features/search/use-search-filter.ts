import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';

import {
  DEFAULT_HOME_FEED_FILTER,
  type HomeFeedFilterState,
} from '@/features/home/home-feed-filter';
import {
  readPersistedHomeFeedFilter,
  writePersistedHomeFeedFilter,
} from '@/features/home/home-feed-filter-storage';
import {
  positionErrorMessage,
  readForegroundPermission,
  requestPosition,
  type Position,
} from '@/lib/geolocation';

const NEAREST_SORT_SETTINGS_HINT =
  'Turn on location in your browser settings to sort by nearest.';

/** Filter and sort state for the search screen, including the location ask for "Nearest". */
export function useSearchFilter(onPosition: (position: Position) => void) {
  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState<HomeFeedFilterState>(
    () => readPersistedHomeFeedFilter() ?? DEFAULT_HOME_FEED_FILTER,
  );
  const [pending, setPending] = useState<HomeFeedFilterState | null>(null);
  const [locating, setLocating] = useState(false);

  const commit = useCallback((next: HomeFeedFilterState) => {
    writePersistedHomeFeedFilter(next);
    setFilter(next);
    setOpen(false);
    setPending(null);
  }, []);

  const apply = useCallback(
    async (next: HomeFeedFilterState) => {
      if (next.sort !== 'nearest' || (await readForegroundPermission()) === 'granted') {
        commit(next);
        return;
      }
      setPending(next);
    },
    [commit],
  );

  const allowLocation = useCallback(() => {
    setLocating(true);
    void requestPosition().then((result) => {
      setLocating(false);
      if (!result.ok) {
        toast.error(positionErrorMessage(result, NEAREST_SORT_SETTINGS_HINT));
        return;
      }
      onPosition(result.position);
      if (pending) commit(pending);
    });
  }, [commit, onPosition, pending]);

  // A saved "Nearest" sort with location since turned off would otherwise stay empty.
  useEffect(() => {
    if (filter.sort !== 'nearest') return;
    void readForegroundPermission().then((permission) => {
      if (permission !== 'granted') setFilter((current) => ({ ...current, sort: 'latest' }));
    });
  }, [filter.sort]);

  return {
    filter,
    openSheet: () => setOpen(true),
    sheet: {
      open,
      filter,
      onClose: () => setOpen(false),
      onApply: (next: HomeFeedFilterState) => void apply(next),
    },
    locationSheet: {
      open: pending !== null,
      loading: locating,
      onAllowLocation: allowLocation,
      onClose: () => {
        if (!locating) setPending(null);
      },
    },
  };
}
