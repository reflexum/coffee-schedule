import { formatInTimeZone } from 'date-fns-tz';
import { readableTimeZone } from './time-zone';

export function shiftTimeRange(shift: { timeZoneId: string; startsAtUtc: string; endsAtUtc: string }) {
  const zone = readableTimeZone(shift.timeZoneId);
  const format = new Intl.DateTimeFormat('ru-RU', {
    timeZone: zone, day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit',
  });
  const start = new Date(shift.startsAtUtc);
  const end = new Date(shift.endsAtUtc);
  const startOffset = formatInTimeZone(start, zone, 'O');
  const endOffset = formatInTimeZone(end, zone, 'O');
  const offset = startOffset === endOffset ? startOffset : `${startOffset} → ${endOffset}`;
  return `${format.formatRange(start, end)} (${offset})`;
}
