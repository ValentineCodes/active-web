import { formatGreeting, formatGreetingPeriod, greetingPeriodKey } from '@/lib/format';

const SESSION_KEY = 'active.homeGreeting.sessionShown';
const DAY_STORAGE_KEY = 'active.homeGreeting.day';

type DayGreetingState = {
  date: string;
  periods: GreetingPeriod[];
};

export type GreetingPeriod = ReturnType<typeof greetingPeriodKey>;

function localDateKey(date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function readDayState(): DayGreetingState {
  if (typeof localStorage === 'undefined') return { date: '', periods: [] };
  try {
    const raw = localStorage.getItem(DAY_STORAGE_KEY);
    if (!raw) return { date: '', periods: [] };
    const parsed = JSON.parse(raw) as DayGreetingState;
    if (!parsed?.date || !Array.isArray(parsed.periods)) return { date: '', periods: [] };
    return parsed;
  } catch {
    return { date: '', periods: [] };
  }
}

function writeDayState(state: DayGreetingState) {
  localStorage.setItem(DAY_STORAGE_KEY, JSON.stringify(state));
}

/** Whether the home greeting toast should appear on this visit. */
export function shouldShowHomeGreetingToast(now = new Date()): boolean {
  if (typeof sessionStorage === 'undefined') return false;
  if (sessionStorage.getItem(SESSION_KEY)) return false;

  const period = greetingPeriodKey(now);
  const today = localDateKey(now);
  const dayState = readDayState();
  if (dayState.date === today && dayState.periods.includes(period)) return false;

  return true;
}

export function markHomeGreetingToastShown(now = new Date()) {
  if (typeof sessionStorage === 'undefined') return;
  const period = greetingPeriodKey(now);
  const today = localDateKey(now);
  const prior = readDayState();
  const periods =
    prior.date === today
      ? prior.periods.includes(period)
        ? prior.periods
        : [...prior.periods, period]
      : [period];

  sessionStorage.setItem(SESSION_KEY, '1');
  writeDayState({ date: today, periods });
}

export function homeGreetingToastMessage(displayName: string | null | undefined): string {
  return formatGreeting(displayName ?? null);
}

export function homeGreetingToastPeriodLabel(): string {
  return formatGreetingPeriod();
}