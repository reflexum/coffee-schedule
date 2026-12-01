import { formatInTimeZone } from 'date-fns-tz';
import { readableTimeZone } from '@/shared/lib/time-zone';

export interface SwapShift {
  id: string;
  coffeeShopId: string;
  coffeeShopName: string;
  timeZoneId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  employeeId: string;
  employeeName: string;
}

type SwapStatus = 'PendingPeer' | 'PendingManager' | 'Approved' | 'Rejected' | 'Expired';

export interface ShiftSwap {
  id: string;
  createdAtUtc: string;
  status: SwapStatus;
  offeredShift: SwapShift;
  targetShift: SwapShift;
}

export const swapQueryKey = ['shift-swaps'] as const;

export const swapStatusLabels: Record<SwapStatus, string> = {
  PendingPeer: 'Ждёт ответа коллеги',
  PendingManager: 'На согласовании',
  Approved: 'Одобрена',
  Rejected: 'Отклонена',
  Expired: 'Утратила силу',
};

export function swapShiftTime(shift: SwapShift) {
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
