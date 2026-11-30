import { addDays, format, parseISO, startOfWeek } from 'date-fns';
import { ru } from 'date-fns/locale';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

const dayFormat = 'yyyy-MM-dd';

export function calendarWeek(anchor: string) {
  const monday = startOfWeek(parseISO(anchor), { weekStartsOn: 1 });
  return Array.from({ length: 7 }, (_, i) => format(addDays(monday, i), dayFormat));
}

export function moveDate(day: string, days: number) {
  return format(addDays(parseISO(day), days), dayFormat);
}

export function weekLabel(days: string[]) {
  const first = parseISO(days[0]);
  const last = parseISO(days[6]);
  const firstFormat = first.getMonth() === last.getMonth() ? 'd' : 'd MMMM';
  return format(first, firstFormat, { locale: ru }) + ' — ' + format(last, 'd MMMM yyyy', { locale: ru });
}

export function localMidnight(day: string, zone: string) {
  return fromZonedTime(day + 'T00:00', zone).toISOString();
}

export function shopToday(zone: string) {
  return formatInTimeZone(new Date(), zone, dayFormat);
}
