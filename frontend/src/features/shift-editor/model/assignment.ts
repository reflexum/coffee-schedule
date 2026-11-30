import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import type { Position } from '@/entities/workforce';
import type { ShiftPreference } from '@/entities/preference';
import { api } from '@/shared/api';

export type CandidatePreference = Pick<ShiftPreference, 'date' | 'type' | 'startTime' | 'endTime' | 'comment'>;

export interface AssignmentCandidate {
  employeeId: string;
  fullName: string;
  avatar?: string | null;
  position: Position;
  busyShifts: { coffeeShopName: string; startsAtUtc: string; endsAtUtc: string }[];
  preferences: CandidatePreference[];
}

export const pickerFormat = 'yyyy-MM-dd HH:mm:ss';

export function instant(value: string | null, zone: string, original?: string): string | null {
  if (!value) return null;
  // During the autumn clock change two instants can have the same local time.
  if (original && formatInTimeZone(original, zone, pickerFormat) === value) return original;
  const date = fromZonedTime(value.replace(' ', 'T'), zone);
  if (!Number.isFinite(+date) || formatInTimeZone(date, zone, pickerFormat) !== value) return null;
  return date.toISOString();
}

export function getCandidates(shopId: string, start: string, end: string, position: Position, shiftId: string | undefined, signal: AbortSignal) {
  const params = new URLSearchParams({ startsAt: start, endsAt: end, requiredPosition: position });
  if (shiftId) params.set('excludeShiftId', shiftId);
  return api<AssignmentCandidate[]>('/shops/' + shopId + '/assignment-candidates?' + params, { signal });
}
