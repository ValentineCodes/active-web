import {
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInHours,
  differenceInMinutes,
  format,
  formatDistanceToNowStrict,
  isThisYear,
  isToday,
  isTomorrow,
  isYesterday,
  startOfDay,
} from 'date-fns';

import { MARKET } from '@/config';

export function formatFileSizeBytes(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes < 1) return null;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/** Chat media download hint — KB/MB with one decimal when useful (e.g. 700 KB, 2.1 MB, 2 MB). */
export function formatMediaAttachmentDownloadSize(bytes: number | null | undefined): string | null {
  if (bytes == null || bytes < 1) return null;
  if (bytes < 1024 * 1024) {
    const kilobytes = bytes / 1024;
    if (kilobytes >= 100 || Math.abs(kilobytes - Math.round(kilobytes)) < 0.05) {
      return `${Math.round(kilobytes)} KB`;
    }
    return `${kilobytes.toFixed(1)} KB`;
  }
  const megabytes = bytes / (1024 * 1024);
  if (Math.abs(megabytes - Math.round(megabytes)) < 0.05) {
    return `${Math.round(megabytes)} MB`;
  }
  return `${megabytes.toFixed(1)} MB`;
}

/**
 * Bucketed metres from the server → vague travel-time wording (not a route estimate).
 */
export function formatProximity(meters: number): string {
  if (meters <= 2500) return 'Nearby';
  if (meters <= 8000) return 'A few minutes away';
  if (meters <= 20_000) return 'About 10 minutes away';
  return 'About 30 minutes away';
}

/** Home feed — travel-time wording from the mock. */
export function formatProximityHome(meters: number): string {
  if (meters <= 2500) return 'Nearby';
  if (meters <= 5000) return '5 mins away';
  if (meters <= 8000) return 'A few minutes away';
  if (meters <= 20_000) return 'About 10 mins away';
  return 'About 30 mins away';
}

/** Area line for offer/when cards — not the full street address. */
export function formatCoarseLocationLabel(locationLabel: string): string {
  const parts = locationLabel
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);
  if (parts.length <= 2) return locationLabel;
  return parts.slice(-2).join(', ');
}

/** Location column beside “When” on request-flow cards (proximity when known). */
export function formatRequestOfferLocationLabel(
  locationLabel: string,
  distanceM: number | null | undefined,
): string {
  if (distanceM != null) return formatProximityHome(distanceM);
  return formatCoarseLocationLabel(locationLabel);
}

/** Home feed — when line without a middle dot separator. */
export function formatWhenHome(scheduledFor: string | null): string {
  if (!scheduledFor) return 'Today';

  const date = new Date(scheduledFor);
  const time = format(date, 'h:mm a');
  if (isToday(date)) return `Today, ${time}`;
  if (isTomorrow(date)) return `Tomorrow, ${time}`;
  if (isThisYear(date)) return `${format(date, 'EEEE')}, ${time}`;
  return `${format(date, 'd MMM yyyy')}, ${time}`;
}

/** Group chat bubble corner time (24-hour, e.g. 14:34). */
export function formatChatBubbleTime(createdAt: string): string {
  return format(new Date(createdAt), 'HH:mm');
}

export function formatGreeting(displayName: string | null): string {
  const period = formatGreetingPeriod();
  const first = formatGreetingFirstName(displayName);
  return first ? `${period}, ${first}` : period;
}

export type GreetingPeriod = 'morning' | 'afternoon' | 'evening';

export function greetingPeriodKey(date = new Date()): GreetingPeriod {
  const hour = date.getHours();
  if (hour < 12) return 'morning';
  if (hour < 17) return 'afternoon';
  return 'evening';
}

export function formatGreetingPeriod(date = new Date()): string {
  const period = greetingPeriodKey(date);
  if (period === 'morning') return 'Good morning';
  if (period === 'afternoon') return 'Good afternoon';
  return 'Good evening';
}

export function formatGreetingFirstName(displayName: string | null): string | null {
  const first = displayName?.trim().split(/\s+/)[0];
  return first ?? null;
}

/** Exact distance — only after selection when coordinates are shared. */
export function formatDistance(meters: number): string {
  if (meters < 1000) return `${meters} m away`;
  return `${(meters / 1000).toFixed(meters < 10_000 ? 1 : 0)} km away`;
}

/** Server notification copy still uses ISO codes in some rows; normalize for display. */
export function formatNotificationCopy(text: string): string {
  return text.replace(/(\d+(?:\.\d+)?)\s+NGN\b/gi, (_, amount: string) =>
    formatMoney(Number(amount), MARKET.currency),
  );
}

export function formatMoney(amount: number, currency: string): string {
  const amountLabel = new Intl.NumberFormat(undefined, {
    maximumFractionDigits: 0,
  }).format(amount);

  if (currency.toUpperCase() === MARKET.currency) {
    return `${MARKET.currencySymbol}${amountLabel}`;
  }

  return new Intl.NumberFormat(undefined, {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format(amount);
}

/** E.164 phone numbers for display (e.g. +234 801 234 5678). */
export function formatPhoneDisplay(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  const countryCode = MARKET.dialCode.replace('+', '');

  if (digits.startsWith(countryCode) && digits.length >= countryCode.length + 7) {
    const national = digits.slice(countryCode.length);
    const grouped = [national.slice(0, 3), national.slice(3, 6), national.slice(6)].filter(
      (part) => part.length > 0,
    );
    return `${MARKET.dialCode} ${grouped.join(' ')}`;
  }

  if (phone.startsWith('+')) return phone;
  return digits.length > 0 ? `+${digits}` : phone;
}

/** When shown on discovery cards — compact, no scheduling jargon. */
export function formatWhenDiscover(scheduledFor: string | null): string {
  if (!scheduledFor) return 'Now';

  const date = new Date(scheduledFor);
  if (isToday(date)) return `Today · ${format(date, 'h:mm a')}`;
  if (isTomorrow(date)) return `Tomorrow · ${format(date, 'h:mm a')}`;
  if (isThisYear(date)) return `${format(date, 'EEE d MMM')} · ${format(date, 'h:mm a')}`;
  return `${format(date, 'd MMM yyyy')} · ${format(date, 'h:mm a')}`;
}

/** Day label for provider commitment copy (e.g. Thursday, Oct 8). */
export function formatCommitmentDayLabel(scheduledFor: string | null): string {
  if (!scheduledFor) return 'today';

  const date = new Date(scheduledFor);
  if (isThisYear(date)) return format(date, 'EEEE, MMM d');
  return format(date, 'EEEE, MMM d, yyyy');
}

/** Short when label for request offer cards (Today / Tomorrow / weekday). */
export function formatWhenRequestCard(scheduledFor: string | null): string {
  if (!scheduledFor) return 'Today';

  const date = new Date(scheduledFor);
  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  if (isThisYear(date)) return format(date, 'EEEE');
  return format(date, 'd MMM yyyy');
}

/** `null` means the requester needs it as soon as possible. */
export function formatWhen(scheduledFor: string | null): string {
  if (!scheduledFor) return 'As soon as possible';

  const date = new Date(scheduledFor);
  if (isToday(date)) return `Today at ${format(date, 'HH:mm')}`;
  if (isTomorrow(date)) return `Tomorrow at ${format(date, 'HH:mm')}`;
  if (isThisYear(date)) return format(date, "EEE d MMM 'at' HH:mm");
  return format(date, "d MMM yyyy 'at' HH:mm");
}

export function formatAgo(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  const distance = formatDistanceToNowStrict(date, { addSuffix: false });

  if (distance === 'less than a minute' || /^(\d+) seconds?$/.test(distance)) {
    return 'Just now';
  }

  if (distance === '1 day') {
    return 'Yesterday';
  }

  return `${distance} ago`;
}

function deadlineCountWord(n: number): string {
  return String(n);
}

function deadlineInPhrase(count: number, singular: string, plural: string): string {
  if (count === 1) return `in a ${singular}`;
  return `in ${deadlineCountWord(count)} ${plural}`;
}

function deadlineAgoPhrase(count: number, singular: string, plural: string): string {
  if (count === 1) return `a ${singular} ago`;
  return `${deadlineCountWord(count)} ${plural} ago`;
}

type DeadlineRelativeParts = { future: boolean; phrase: string };

function capitalizeDeadlinePhrase(phrase: string): string {
  if (!phrase) return phrase;
  return phrase.charAt(0).toUpperCase() + phrase.slice(1);
}

/** Core relative deadline phrase without “Due” / “Deadline was” qualifiers. */
export function formatDeadlineRelativePlain(
  deadlineIso: string | null | undefined,
  now = new Date(),
): string {
  if (!deadlineIso) return capitalizeDeadlinePhrase('today');

  const date = new Date(deadlineIso);
  if (Number.isNaN(date.getTime())) return capitalizeDeadlinePhrase('not set');

  return capitalizeDeadlinePhrase(deadlineRelativeParts(date, now).phrase);
}

/** Detail cards and feeds — bare relative phrase (label “Deadline” is separate). */
export function formatDetailDeadlineRelative(
  deadlineIso: string | null | undefined,
  now = new Date(),
): string {
  return formatDeadlineRelativePlain(deadlineIso, now);
}

/** Feed post cards — prefixes “Ends …” (future) or “Ended …” (past). */
export function formatFeedDeadlineRelative(
  deadlineIso: string | null | undefined,
  now = new Date(),
): string {
  if (!deadlineIso) return 'ends today';

  const date = new Date(deadlineIso);
  if (Number.isNaN(date.getTime())) return 'ends today';

  const { future, phrase } = deadlineRelativeParts(date, now);
  const label = future ? `ends ${phrase}` : `ended ${phrase}`;
  return label.toLowerCase();
}

/** For “respond by …” / “until …” copy — avoids “by in five days”. */
export function formatDeadlineRespondByPhrase(
  deadlineIso: string | null | undefined,
  now = new Date(),
): string {
  const plain = formatDeadlineRelativePlain(deadlineIso, now);
  if (plain === 'not set') return plain;
  if (plain.startsWith('in ') || plain.startsWith('next ')) return plain;
  return `by ${plain}`;
}

function deadlineRelativeParts(date: Date, now: Date): DeadlineRelativeParts {
  const calendarDays = differenceInCalendarDays(startOfDay(date), startOfDay(now));

  if (calendarDays === 0) {
    if (date.getTime() >= now.getTime()) {
      return { future: true, phrase: 'today' };
    }
    const hours = differenceInHours(now, date);
    if (hours < 1) {
      const minutes = Math.max(1, differenceInMinutes(now, date));
      return {
        future: false,
        phrase: minutes === 1 ? '1 minute ago' : `${deadlineCountWord(minutes)} minutes ago`,
      };
    }
    return {
      future: false,
      phrase: hours === 1 ? '1 hour ago' : `${deadlineCountWord(hours)} hours ago`,
    };
  }

  if (calendarDays === 1) {
    return { future: true, phrase: 'tomorrow' };
  }

  if (calendarDays === -1) {
    return { future: false, phrase: 'yesterday' };
  }

  if (calendarDays >= 2 && calendarDays <= 6) {
    return { future: true, phrase: `next ${format(date, 'EEEE')}` };
  }

  if (calendarDays <= -2 && calendarDays >= -6) {
    return { future: false, phrase: `last ${format(date, 'EEEE')}` };
  }

  const absDays = Math.abs(calendarDays);
  const future = calendarDays > 0;

  if (absDays < 14) {
    const phrase = future
      ? deadlineInPhrase(absDays, 'day', 'days')
      : deadlineAgoPhrase(absDays, 'day', 'days');
    return { future, phrase };
  }

  const weeks = Math.round(absDays / 7);
  if (absDays < 60) {
    const phrase = future
      ? deadlineInPhrase(weeks, 'week', 'weeks')
      : deadlineAgoPhrase(weeks, 'week', 'weeks');
    return { future, phrase };
  }

  const months = Math.max(1, Math.abs(differenceInCalendarMonths(date, now)));
  if (months < 12) {
    const phrase = future
      ? deadlineInPhrase(months, 'month', 'months')
      : deadlineAgoPhrase(months, 'month', 'months');
    return { future, phrase };
  }

  const years = Math.max(1, Math.round(months / 12));
  const phrase = future
    ? deadlineInPhrase(years, 'year', 'years')
    : deadlineAgoPhrase(years, 'year', 'years');
  return { future, phrase };
}

/** Centered day label in the chat timeline (Today, Yesterday, weekday, …). */
export function formatChatDayLabel(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';

  if (isToday(date)) return 'Today';
  if (isTomorrow(date)) return 'Tomorrow';
  if (isYesterday(date)) return 'Yesterday';
  if (isThisYear(date)) return format(date, 'EEEE, MMM d');
  return format(date, 'EEEE, MMM d, yyyy');
}

export function formatRating(average: number | null, count: number): string {
  if (count === 0 || average === null) return 'No ratings yet';
  return `${average.toFixed(1)} (${count})`;
}

/** Social-style compact counts (e.g. 1500 → 1.5K, 12000 → 12K). */
export function formatSocialReactionCount(count: number): string {
  if (!Number.isFinite(count)) return '0';
  const n = Math.max(0, Math.floor(count));
  if (n < 1000) return String(n);
  if (n < 10_000) {
    const thousands = Math.round((n / 1000) * 10) / 10;
    const label = Number.isInteger(thousands) ? String(thousands) : thousands.toFixed(1);
    return `${label}K`;
  }
  return `${Math.round(n / 1000)}K`;
}
