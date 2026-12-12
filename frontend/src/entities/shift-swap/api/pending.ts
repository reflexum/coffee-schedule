import { queryOptions } from '@tanstack/react-query';
import { api } from '@/shared/api';
import { swapQueryKey } from '../model/swap';

export function pendingSwapsQuery(employeeId: string, position: string) {
  return queryOptions({
    queryKey: [...swapQueryKey, 'pending-count', employeeId, position],
    queryFn: ({ signal }) => api<number>('/shifts/swaps/pending-count', { signal }),
    enabled: position === 'Barista' || position === 'Manager',
    refetchInterval: 30_000,
  });
}
