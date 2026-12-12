import { queryOptions } from '@tanstack/react-query';
import { api } from '@/shared/api';
import type { Session } from '../model/session';

export interface EmployeeDocuments {
  medicalValidUntil: string | null;
  medicalStatus: 'Unknown' | 'Valid' | 'Expired';
  medicalReminder?: 'Expiring' | 'Expired' | null;
  daysLeft?: number | null;
  certificationLevel: string | null;
  lastDocumentCheck: string | null;
}

export interface MyProfile extends Pick<Session, 'employeeId' | 'fullName' | 'position'> {
  avatar: string | null;
  email: string;
  phone: string;
  primaryCoffeeShopId: string | null;
  shops: { id: string; name: string; address: string }[];
  documents?: EmployeeDocuments;
  canViewTimesheet?: boolean;
}

export function myProfileQuery(employeeId: string) {
  return queryOptions({
    queryKey: ['my-profile', employeeId],
    queryFn: ({ signal }) => api<MyProfile>('/profile/me', { signal }),
  });
}
