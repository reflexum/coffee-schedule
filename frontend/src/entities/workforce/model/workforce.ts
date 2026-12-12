export const workforceQueryKeys = {
  schedule: ['my-schedule'],
  employees: ['employees'],
} as const;

export const positionLabels = {
  Manager: 'Управляющий',
  ShiftLead: 'Менеджер смены',
  Barista: 'Бариста',
  Trainee: 'Стажёр',
} as const;

export type Position = keyof typeof positionLabels;

export interface CoffeeShop {
  id: string;
  name: string;
  address: string;
  timeZoneId: string;
  openingTime: string;
  closingTime: string;
  isActive: boolean;
}

export interface Employee {
  id: string;
  fullName: string;
  avatar?: string | null;
  email: string;
  phone: string;
  position: Position;
  primaryCoffeeShopId: string | null;
  isActive: boolean;
  accessibleCoffeeShopIds: string[];
  medical?: {
    medicalStatus: 'Unknown' | 'Valid' | 'Expired';
    medicalValidUntil: string | null;
    medicalReminder: 'Expiring' | 'Expired' | null;
    daysLeft: number | null;
  };
}
