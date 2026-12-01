import type { Attendance } from '@/entities/attendance';
import type { Position } from '@/entities/workforce';

type ShiftStatus = 'Draft' | 'Published' | 'Cancelled';

export interface Shift {
  attendance?: Attendance | null;
  id: string;
  coffeeShopId: string;
  coffeeShopName: string;
  startsAtUtc: string;
  endsAtUtc: string;
  requiredPosition: Position;
  assignedEmployeeId: string | null;
  assignedEmployeeName: string | null;
  assignedEmployeeAvatar: string | null;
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
