import type { Attendance } from '@/entities/attendance';
import { addDays, format, startOfWeek } from 'date-fns';
import { api } from '@/shared/api';
import type { Position } from '@/entities/workforce';
import { readableTimeZone } from '@/shared/lib/time-zone';

interface Coworker {
  employeeId: string;
  fullName: string;
  position: Position;
  phone: string;
  shiftStartsAtUtc: string;
  shiftEndsAtUtc: string;
}

interface MyShift {
  attendance?: Attendance | null;
  shiftId: string;
  coffeeShopId: string;
  coffeeShopName: string;
  coffeeShopAddress: string;
  timeZoneId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  role: Position;
  notes: string | null;
  coworkers: Coworker[];
}

export function monday(date: Date) {
  return startOfWeek(date, { weekStartsOn: 1 });
}

export function dateKey(date: Date) {
  return format(date, 'yyyy-MM-dd');
}

function shopDate(instant: Date, timeZone: string) {
  return new Intl.DateTimeFormat('sv-SE', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(instant);
}

export function timeRange(start: string, end: string, timeZone: string) {
  const from = new Date(start);
  const to = new Date(end);
  const overnight = shopDate(from, timeZone) !== shopDate(to, timeZone);
  const clock = new Intl.DateTimeFormat('ru-RU', {
    timeZone, hour: '2-digit', minute: '2-digit',
    ...(overnight ? { day: 'numeric', month: 'short' } as const : {}),
  });
  return `${clock.format(from)} — ${clock.format(to)}`;
}

export async function loadWeek(week: Date, signal: AbortSignal) {
  const first = dateKey(week);
  const next = dateKey(addDays(week, 7));
  // A Monday in Tokyo starts on Sunday UTC. Fetch the boundaries for all shops
  // then keep the shifts touching the selected local calendar week.
  const params = new URLSearchParams({
    from: dateKey(addDays(week, -1)) + 'T00:00:00Z',
    to: dateKey(addDays(week, 8)) + 'T00:00:00Z',
  });
  const { shifts } = await api<{ shifts: MyShift[] }>(`/schedule/my?${params}`, { signal });
  return shifts.map(shift => {
    const zone = readableTimeZone(shift.timeZoneId);
    return {
      ...shift,
      zone,
      firstDay: shopDate(new Date(shift.startsAtUtc), zone),
      // A shift ending exactly at midnight belongs to the preceding day.
      lastDay: shopDate(new Date(Date.parse(shift.endsAtUtc) - 1), zone),
    };
  }).filter(shift => shift.firstDay < next && shift.lastDay >= first);
}

export type WeekShift = Awaited<ReturnType<typeof loadWeek>>[number];
