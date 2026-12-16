const IST_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Kolkata',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

const YYYY_MM_DD_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns today's calendar date in Asia/Kolkata as YYYY-MM-DD (FR-EXP-10). */
export function todayIstDateString(now: Date): string {
  return IST_DATE_FORMATTER.format(now);
}

/** Validates YYYY-MM-DD as a real calendar date (e.g. rejects 2026-02-30). */
export function isValidCalendarDateString(value: string): boolean {
  const match = YYYY_MM_DD_REGEX.exec(value);
  if (!match) {
    return false;
  }
  const year = Number.parseInt(match[1]!, 10);
  const month = Number.parseInt(match[2]!, 10);
  const day = Number.parseInt(match[3]!, 10);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return (
    utc.getUTCFullYear() === year &&
    utc.getUTCMonth() === month - 1 &&
    utc.getUTCDate() === day
  );
}

/** OD-12a (DR-008): Future-dated expenses beyond today (Asia/Kolkata) are rejected. */
export function validateExpenseDate(
  dateStr: string,
  now: Date,
): { ok: true; dateStr: string } | { ok: false; message: string } {
  const trimmed = dateStr.trim();
  if (!isValidCalendarDateString(trimmed)) {
    return { ok: false, message: 'Enter a valid expense date.' };
  }
  const today = todayIstDateString(now);
  if (trimmed > today) {
    return {
      ok: false,
      message: 'Future-dated expenses are not allowed. Choose today or an earlier date.',
    };
  }
  return { ok: true, dateStr: trimmed };
}
