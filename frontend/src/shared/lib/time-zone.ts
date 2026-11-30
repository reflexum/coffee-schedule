/** Use the returned zone for both the wall-clock time and its visible label. */
export function readableTimeZone(timeZoneId: string) {
  try {
    new Intl.DateTimeFormat('ru', { timeZone: timeZoneId });
    return timeZoneId;
  } catch {
    return 'UTC';
  }
}
