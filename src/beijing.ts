// Planner alarms use the same UTC+8 wall time on every device. Neither the
// browser's nor the cloud function's local time zone enters the conversion.
export function beijingDay(now = Date.now()): string {
  return new Date(now + 8 * 3600000).toISOString().slice(0, 10)
}
export function reminderMillis(s: string): number {
  if (!/^\d{4}-\d\d-\d\dT(?:[01]\d|2[0-3]):[0-5]\d$/.test(s)) return NaN
  const at = Date.parse(s + ':00+08:00')
  return Number.isFinite(at) && beijingDay(at) === s.slice(0, 10) ? at : NaN
}
