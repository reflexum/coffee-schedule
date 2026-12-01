import { queryOptions } from '@tanstack/react-query';
import { api } from '@/shared/api';

export const notificationKey = (employeeId: string) => ['notifications', employeeId] as const;

export const unreadQuery = (employeeId: string) => queryOptions({
  queryKey: [...notificationKey(employeeId), 'unread'],
  queryFn: ({ signal }) => api<boolean>('/notifications/my/unread', { signal }),
  refetchInterval: 30_000,
});
