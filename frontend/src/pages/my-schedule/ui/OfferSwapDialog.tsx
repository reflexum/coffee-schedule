import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Divider, Group, Modal, Radio, Skeleton, Stack, Text } from '@mantine/core';
import { shiftTimeRange } from '@/shared/lib/shift-time-range';
import { SwapShiftDetails, swapQueryKey, type ShiftSwap, type SwapShift } from '@/entities/shift-swap';
import { api } from '@/shared/api';

export function OfferSwapDialog({ target, employeeId, onClose }: { target: SwapShift; employeeId: string; onClose: () => void }) {
  const [selectedId, setSelectedId] = useState('');
  const client = useQueryClient();
  const navigate = useNavigate();
  const options = useQuery({
    queryKey: [...swapQueryKey, 'options', employeeId, target.id],
    queryFn: ({ signal }) => api<SwapShift[]>('/shifts/swaps/options?' + new URLSearchParams({ targetShiftId: target.id }), { signal }),
    staleTime: 0,
  });
  const create = useMutation({
    mutationFn: (offeredShiftId: string) => api<ShiftSwap>('/shifts/swaps', {
      method: 'POST', body: JSON.stringify({ offeredShiftId, targetShiftId: target.id }),
    }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: swapQueryKey });
      navigate('/swaps?view=outgoing');
    },
    onError: () => { void options.refetch(); },
  });
  const selected = options.data?.find(s => s.id === selectedId);
  return <Modal opened centered title="Предложить обмен" closeButtonProps={{ 'aria-label': 'Закрыть предложение обмена' }}
    onClose={() => { if (!create.isPending) onClose(); }}>
    <Stack gap="md">
      <SwapShiftDetails shift={target} label="Смена коллеги" />
      <Divider />
      {options.isPending && <Skeleton height={60} role="status" aria-label="Загрузка подходящих смен" />}
      {options.isError && <Alert color="red" role="alert" title="Не удалось загрузить подходящие смены">
        <Text size="sm">{options.error.message}</Text>
        <Button size="xs" variant="subtle" onClick={() => void options.refetch()}>Повторить</Button>
      </Alert>}
      {options.isSuccess && (options.data.length > 0
        ? <Radio.Group label="Ваша смена для обмена" value={selectedId} onChange={setSelectedId}>
            <Stack mt="xs" gap="md">
              {options.data.map(shift => <Radio key={shift.id} value={shift.id} disabled={create.isPending}
                label={shiftTimeRange(shift)} description={shift.coffeeShopName} />)}
            </Stack>
          </Radio.Group>
        : <Text size="sm">У вас нет подходящих смен для обмена с этим сотрудником.</Text>)}
      {create.isError && <Alert color="red" role="alert">{create.error.message}</Alert>}
      <Group justify="flex-end">
        <Button variant="default" disabled={create.isPending} onClick={onClose}>Закрыть</Button>
        <Button loading={create.isPending} disabled={!options.isSuccess || !selected}
          onClick={() => selected && create.mutate(selected.id)}>Отправить заявку</Button>
      </Group>
    </Stack>
  </Modal>;
}
