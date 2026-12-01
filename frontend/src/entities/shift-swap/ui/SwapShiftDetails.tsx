import { Stack, Text } from '@mantine/core';
import { swapShiftTime, type SwapShift } from '../model/swap';

export function SwapShiftDetails({ shift, label }: { shift: SwapShift; label: string }) {
  return <Stack gap={2} style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
    <Text size="xs" c="dimmed">{label}</Text>
    <Text fw={650}>{shift.employeeName}</Text>
    <Text size="sm">{swapShiftTime(shift)}</Text>
    <Text size="sm" c="dimmed">{shift.coffeeShopName}</Text>
  </Stack>;
}
