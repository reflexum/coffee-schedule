import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Modal, Radio, Skeleton, Stack, Text } from '@mantine/core';
import { ArrowDownLeft } from 'lucide-react';
import { SwapShiftDetails, swapQueryKey, type ShiftSwap, type SwapShift } from '@/entities/shift-swap';
import { api } from '@/shared/api';
import css from './schedule.module.css';

interface Props {
  target: SwapShift;
  employeeId: string;
  offeredId?: string;
  onClose: () => void;
}

export function OfferSwapDialog({ target, employeeId, offeredId, onClose }: Props) {
  const [selectedId, setSelectedId] = useState(offeredId ?? '');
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
      navigate('/swaps?view=outgoing', { replace: !!offeredId });
    },
    onError: () => { void options.refetch(); },
  });
  const shifts = options.isSuccess ? [...options.data] : [];
  if (offeredId) shifts.sort((a, b) => Number(b.id === offeredId) - Number(a.id === offeredId));
  const selected = shifts.find(s => s.id === selectedId);
  const choices = shifts.length > 0;
  return <Modal opened centered size="md" title="Предложить обмен" closeButtonProps={{ 'aria-label': 'Закрыть предложение обмена' }}
    xOffset="0.7rem" yOffset="0.7rem"
    onClose={() => { if (!create.isPending) onClose(); }}>
    <Stack gap={12}>
      <div className={css.target}>
        <SwapShiftDetails shift={target} label={<><ArrowDownLeft size={17} aria-hidden />Вы берёте · {target.employeeName}</>} />
      </div>
      {options.isPending && <Skeleton height={60} role="status" aria-label="Загрузка подходящих смен" />}
      {options.isError && <Alert color="red" role="alert" title="Не удалось загрузить подходящие смены">
        <Text size="sm">{options.error.message}</Text>
        <Button size="xs" variant="subtle" onClick={() => void options.refetch()}>Повторить</Button>
      </Alert>}
      {choices && <>
        {selectedId && !selected && <Alert role="status" color="orange">Эту смену предложить нельзя. Выберите другую из списка.</Alert>}
        <Radio.Group label="Какую смену вы отдаёте?" value={selectedId} onChange={value => {
          setSelectedId(value);
          create.reset();
        }} disabled={create.isPending}>
          <Stack mt={6} gap={8}>
            {shifts.map(shift => <Radio key={shift.id} value={shift.id} className={css.option}
              label={<SwapShiftDetails shift={shift} />} />)}
          </Stack>
        </Radio.Group>
        <Text size="sm" c="dimmed">Для обмена нужны согласие коллеги и одобрение управляющего.</Text>
      </>}
      {options.isSuccess && !choices && <div>
        <Text fw={700}>Нет подходящих смен</Text>
        <Text size="sm" c="dimmed" mt={4}>Обмен возможен, если вы оба работаете в этих кофейнях и свободны в новое время. Уже отправленные варианты не показываются.</Text>
      </div>}
      {create.isError && <Alert color="red" role="alert">{create.error.message}</Alert>}
      <div className={css.dialogActions}>
        <Button variant="default" disabled={create.isPending} onClick={onClose}>{choices ? 'Назад' : 'К графику'}</Button>
        {choices && <Button loading={create.isPending} disabled={!selected || options.isFetching}
          onClick={() => selected && create.mutate(selected.id)}>Отправить заявку</Button>}
      </div>
    </Stack>
  </Modal>;
}
