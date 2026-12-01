import { useState } from 'react';
import { Alert, Button, Stack, Text, Textarea } from '@mantine/core';
import { DateTimePicker } from '@mantine/dates';
import { useMutation } from '@tanstack/react-query';
import { formatInTimeZone } from 'date-fns-tz';
import { AttendanceSummary } from '@/entities/attendance';
import { api } from '@/shared/api';
import { instant, pickerFormat } from '../model/shift-time';
import type { Shift } from '../model/shift';

export function AttendanceCorrection({ shift, zone, canCorrect, onChanged }: {
  shift: Shift; zone: string; canCorrect: boolean; onChanged: (message: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const start = shift.attendance?.actualStartUtc;
  const end = shift.attendance?.actualEndUtc;
  const [from, setFrom] = useState<string | null>(() => formatInTimeZone(start || shift.startsAtUtc, zone, pickerFormat));
  const [to, setTo] = useState<string | null>(() => end ? formatInTimeZone(end, zone, pickerFormat) : null);
  const actualStartUtc = instant(from, zone, start ?? undefined);
  const actualEndUtc = instant(to, zone, end ?? undefined);
  const valid = actualStartUtc && Date.parse(actualStartUtc) <= Date.now() && (!to || (actualEndUtc &&
    Date.parse(actualEndUtc) > Date.parse(actualStartUtc) && Date.parse(actualEndUtc) <= Date.now()));
  const changed = actualStartUtc !== (start ?? null) || actualEndUtc !== (end ?? null);
  const correction = useMutation({
    mutationFn: () => api('/shifts/' + shift.id + '/attendance', {
      method: 'PUT', body: JSON.stringify({ actualStartUtc, actualEndUtc, reason: reason.trim() }),
    }),
    onSuccess: () => onChanged('Отметки смены исправлены'),
  });
  const pickerProps = { locale: 'ru', valueFormat: 'D MMM YYYY, HH:mm', dropdownType: 'modal' as const,
    modalProps: { centered: true }, timePickerProps: { withDropdown: true, popoverProps: { withinPortal: false } } };
  return <Stack mt="lg" gap="xs" maw={480}>
    <Text fw={600}>Фактическое время</Text>
    {start ? <AttendanceSummary attendance={shift.attendance} zone={zone} /> : <Text size="sm" c="dimmed">Приход пока не отмечен.</Text>}
    {canCorrect && (editing ? <>
      <DateTimePicker {...pickerProps} label="Фактический приход" submitButtonProps={{ 'aria-label': 'Подтвердить приход' }} value={from} onChange={setFrom} />
      <Button type="button" size="compact-sm" variant="subtle" w="fit-content"
        onClick={() => setFrom(formatInTimeZone(shift.startsAtUtc, zone, pickerFormat))}>Подставить плановое начало</Button>
      <DateTimePicker {...pickerProps} clearable label="Фактический уход" value={to} onChange={setTo} />
      <Textarea label="Причина корректировки" withAsterisk maxLength={500} value={reason} onChange={e => setReason(e.currentTarget.value)} />
      {correction.isError && <Alert role="alert" color="red">{correction.error.message}</Alert>}
      <Button type="button" disabled={!valid || !changed || !reason.trim()} loading={correction.isPending}
        onClick={() => correction.mutate()}>Сохранить отметки</Button>
    </> : <Button type="button" variant="light" onClick={() => setEditing(true)}>Исправить отметки</Button>)}
  </Stack>;
}
