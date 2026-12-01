import type { Position } from '@/entities/workforce';
import type { ShiftPreference } from '@/entities/preference';
import { api } from '@/shared/api';

export type CandidatePreference = Pick<ShiftPreference, 'date' | 'type' | 'startTime' | 'endTime' | 'comment'>;

export interface AssignmentCandidate {
  employeeId: string;
  fullName: string;
  avatar?: string | null;
  position: Position;
  medicalExpired?: boolean;
  busyShifts: { coffeeShopName: string; startsAtUtc: string; endsAtUtc: string }[];
  preferences: CandidatePreference[];
}

export function getCandidates(shopId: string, start: string, end: string, position: Position, shiftId: string | undefined, signal: AbortSignal) {
  const params = new URLSearchParams({ startsAt: start, endsAt: end, requiredPosition: position });
  if (shiftId) params.set('excludeShiftId', shiftId);
  return api<AssignmentCandidate[]>('/shops/' + shopId + '/assignment-candidates?' + params, { signal });
}
