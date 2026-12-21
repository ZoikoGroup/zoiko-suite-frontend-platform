// Display formatting for backend values.
//
// Server and client both import this, so it must stay free of Node- and
// DOM-specific APIs. Intl is available in both.

const CALENDAR_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Money, with the currency the backend actually stored. Amounts in different
 *  currencies are never combined — no service in the suite holds an FX rate. */
export function formatMoney(
  amount: number,
  currency: string,
  options: { maximumFractionDigits?: number } = {},
): string {
  // A malformed or stub backend response can hand this a missing amount —
  // fall back to a visible placeholder rather than crashing the caller.
  const safeAmount = Number.isFinite(amount) ? amount : 0;
  try {
    return new Intl.NumberFormat("en-GB", {
      style: "currency",
      currency,
      maximumFractionDigits: options.maximumFractionDigits ?? 2,
    }).format(safeAmount);
  } catch {
    // Intl throws RangeError on a currency code it does not recognise, and
    // several services accept any string in that column. A stored typo should
    // render as a number, not blank the whole panel.
    return `${safeAmount.toLocaleString("en-GB")} ${currency || "—"}`;
  }
}

/**
 * Format a plain number with locale-aware grouping (e.g., "1,234").
 */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-GB").format(value);
}

/**
 * Format a duration (in seconds) as a human-readable string.
 * e.g., 3661 -> "1h 1m 1s"
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "—";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  const parts: string[] = [];
  if (h > 0) parts.push(`${h}h`);
  if (m > 0) parts.push(`${m}m`);
  if (s > 0 || parts.length === 0) parts.push(`${s}s`);
  return parts.join(" ");
}

/**
 * A calendar date or a timestamp, rendered as a date.
 *
 * Values from a Postgres DATE column arrive as "YYYY-MM-DD" and are formatted in
 * UTC deliberately. Parsing one yields UTC midnight, so formatting it in a
 * timezone behind UTC would show the previous day — a contract effective from
 * the 1st would read as starting on the 31st.
 */
export function formatDate(value: string): string {
  const isCalendarDate = CALENDAR_DATE_RE.test(value);
  const date = new Date(isCalendarDate ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(date.getTime())) return value;

  return new Intl.DateTimeFormat("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    ...(isCalendarDate ? { timeZone: "UTC" } : {}),
  }).format(date);
}

/** A timestamp, to the minute. Used where the time of an action matters — when
 *  a contract was signed, when a version was appended. */
export function formatDateTime(value: string, timeZone?: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;

  const options: Intl.DateTimeFormatOptions = {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  };
  // An instant labelled with its zone (a deadline clock's) is shown in that
  // zone; an unknown zone name falls back to the reader's local time.
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat("en-GB", { ...options, timeZone }).format(date);
    } catch {
      /* RangeError: not an IANA zone */
    }
  }
  return new Intl.DateTimeFormat("en-GB", options).format(date);
}

/**
 * Shorten an opaque backend identifier for display.
 *
 * Contract ids are "ctr-" plus a UUID and principal ids are bare UUIDs; neither
 * fits a table cell. The full value stays available as a title attribute at the
 * call site rather than being thrown away here.
 */
export function shortId(value: string): string {
  return value.length <= 12 ? value : `${value.slice(0, 8)}…${value.slice(-4)}`;
}
