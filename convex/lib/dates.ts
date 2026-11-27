// Loan dates are calendar days (YYYY-MM-DD) compared as strings, in UTC.

export function todayUtc(nowMs = Date.now()) {
  return new Date(nowMs).toISOString().slice(0, 10);
}

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(value);
}
