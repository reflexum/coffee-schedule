import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const pickerFormat = 'yyyy-MM-dd HH:mm:ss';

export function instant(value: string | null, zone: string, original?: string): string | null {
  if (!value) return null;
  // During the autumn clock change two instants can have the same local time.
  if (original && formatInTimeZone(original, zone, pickerFormat) === value) return original;
  const date = fromZonedTime(value.replace(' ', 'T'), zone);
  if (!Number.isFinite(date.getTime()) || formatInTimeZone(date, zone, pickerFormat) !== value) return null;
  return date.toISOString();
}
