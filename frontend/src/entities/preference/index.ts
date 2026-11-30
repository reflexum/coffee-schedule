import type { Position } from '@/entities/workforce/@x/preference';

export type PreferenceType = 'Preferred' | 'Unavailable';

export interface ShiftPreference {
  id: string;
  employeeId: string;
  employeeName: string;
  employeePosition: Position;
  date: string;
  startTime: string | null;
  endTime: string | null;
  type: PreferenceType;
  comment: string | null;
  createdAtUtc: string;
}
