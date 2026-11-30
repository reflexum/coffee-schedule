import type { Position } from '@/entities/workforce';

export type ShiftStatus = 'Draft' | 'Published' | 'Cancelled';

export interface Shift {
  id: string;
  coffeeShopId: string;
  coffeeShopName: string;
  startsAtUtc: string;
  endsAtUtc: string;
  requiredPosition: Position;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  status: ShiftStatus;
  notes: string | null;
  publishedAtUtc: string | null;
  warnings?: string[] | null;
}

export const shiftStatusLabels: Record<ShiftStatus, string> = {
  Draft: 'Черновик',
  Published: 'Опубликована',
  Cancelled: 'Отменена',
};
