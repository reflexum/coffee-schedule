export interface SwapShift {
  id: string;
  coffeeShopId: string;
  coffeeShopName: string;
  timeZoneId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  employeeId: string;
  employeeName: string;
}

type SwapStatus = 'PendingPeer' | 'PendingManager' | 'Approved' | 'Rejected' | 'Expired';

export interface ShiftSwap {
  id: string;
  createdAtUtc: string;
  status: SwapStatus;
  warnings?: string[];
  offeredShift: SwapShift;
  targetShift: SwapShift;
}

export const swapQueryKey = ['shift-swaps'] as const;

export const swapStatusLabels: Record<SwapStatus, string> = {
  PendingPeer: 'Ждёт ответа коллеги',
  PendingManager: 'На согласовании',
  Approved: 'Одобрена',
  Rejected: 'Отклонена',
  Expired: 'Утратила силу',
};
