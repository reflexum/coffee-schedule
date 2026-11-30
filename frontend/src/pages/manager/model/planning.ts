import type { Position } from '@/entities/workforce';
import type { Shift } from '@/features/shift-editor';

export interface PlanningSlot {
  day: string;
  position: Position;
  shift?: Shift;
  employeeId?: string;
  window?: { startTime: string; endTime: string };
}

export const boardRows = [
  { label: 'Бариста', position: 'Barista', positions: ['Barista'] },
  { label: 'Руководители', position: 'ShiftLead', positions: ['Manager', 'ShiftLead'] },
  { label: 'Стажёры', position: 'Trainee', positions: ['Trainee'] },
] satisfies { label: string; position: Position; positions: Position[] }[];
