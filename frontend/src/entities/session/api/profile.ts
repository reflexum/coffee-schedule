import { queryOptions } from '@tanstack/react-query';
import { api } from '@/shared/api';
import type { Session } from '../model/session';

export interface EmployeeDocuments {
  medicalValidUntil: string | null;
  medicalStatus: 'Unknown' | 'Valid' | 'Expired';
  certificationLevel: string | null;
  lastDocumentCheck: string | null;
}

export interface MyProfile extends Pick<Session, 'employeeId' | 'fullName' | 'position'> {
  avatar: string | null;
  documents?: EmployeeDocuments;
  canViewTimesheet?: boolean;
}

export function myProfileQuery(employeeId: string) {
  return queryOptions({
    queryKey: ['my-profile', employeeId],
    queryFn: ({ signal }) => api<MyProfile>('/profile/me', { signal }),
  });
}
