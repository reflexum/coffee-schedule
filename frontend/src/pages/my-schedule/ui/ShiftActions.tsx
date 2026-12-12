import { useEffect, useState } from 'react';
import { Alert, Button, Stack } from '@mantine/core';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight } from 'lucide-react';
import { AttendanceSummary } from '@/entities/attendance';
import { workforceQueryKeys } from '@/entities/workforce';
import { api } from '@/shared/api';
import type { WeekShift } from '../model/week';
import css from './schedule.module.css';

export function ShiftActions({ shift, onOffer }: { shift: WeekShift; onOffer?: (shift: WeekShift) => void }) {
  const client = useQueryClient();
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const boundaries = [shift.startsAtUtc, shift.endsAtUtc].map(Date.parse).filter(time => time > Date.now());
    const next = Math.min(...boundaries) - Date.now();
    if (Number.isFinite(next) && next <= 2_147_483_647) {
      const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, next) + 10);
      return () => window.clearTimeout(timer);
    }
  }, [now, shift.startsAtUtc, shift.endsAtUtc]);
  const mark = useMutation({
    mutationFn: (action: string) => api('/shifts/' + shift.shiftId + '/' + action, { method: 'POST' }),
    onSuccess: () => client.invalidateQueries({ queryKey: workforceQueryKeys.schedule }),
  });
  const active = Date.parse(shift.startsAtUtc) <= now && now < Date.parse(shift.endsAtUtc);
  const started = !!shift.attendance?.actualStartUtc;
  if (!started && onOffer && Date.parse(shift.startsAtUtc) > now) {
    return <Button variant="light" leftSection={<ArrowLeftRight size={16} aria-hidden />} className={css.offer}
      onClick={() => onOffer(shift)}>Обменять смену</Button>;
  }
  if (!started && !active) return null;
  return <Stack mt="xs" align="flex-start" gap="xs">
    <AttendanceSummary attendance={shift.attendance} zone={shift.zone} />
    {!shift.attendance?.actualEndUtc && <Button variant="light" size="xs" loading={mark.isPending}
      onClick={() => mark.mutate(started ? 'check-out' : 'check-in')}>{started ? 'Отметить уход' : 'Отметить приход'}</Button>}
    {mark.isError && <Alert color="red" role="alert">{mark.error.message}</Alert>}
  </Stack>;
}
