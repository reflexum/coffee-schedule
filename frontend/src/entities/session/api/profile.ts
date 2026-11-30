import { queryOptions } from '@tanstack/react-query';
import { api } from '@/shared/api';
import type { Session } from '../model/session';

export interface MyProfile extends Pick<Session, 'employeeId' | 'fullName' | 'position'> {
  avatar: string | null;
}

export function myProfileQuery(employeeId: string) {
  return queryOptions({
    queryKey: ['my-profile', employeeId],
    queryFn: ({ signal }) => api<MyProfile>('/profile/me', { signal }),
  });
}
