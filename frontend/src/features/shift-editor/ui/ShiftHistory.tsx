import { useState } from 'react';
import { Alert, Loader, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { positionLabels, type Position } from '@/entities/workforce';
import { api } from '@/shared/api';
import { shiftStatusLabels, type Shift } from '../model/shift';

interface Snapshot {
  startsAtUtc: string;
  endsAtUtc: string;
  requiredPosition: Position;
  assignedEmployeeName: string | null;
  status: Shift['status'];
  notes: string | null;
  actualStartUtc: string | null;
  actualEndUtc: string | null;
  latenessMinutes: number;
}

interface Entry {
  id: string;
  occurredAtUtc: string;
  actorName: string | null;
  event: string;
  reason: string | null;
  before: Snapshot | null;
  after: Snapshot;
}

const events: Record<string, string> = {
  Created: 'Смена создана', Reassigned: 'Изменён исполнитель', Rescheduled: 'Перенесена смена',
  Updated: 'Изменены условия', Published: 'Смена опубликована', Cancelled: 'Смена отменена',
  CheckedIn: 'Отмечен приход', CheckedOut: 'Отмечен уход', AttendanceCorrected: 'Исправлены отметки',
};

function fields(state: Snapshot, format: (value: string) => string) {
  return {
    'Начало': format(state.startsAtUtc), 'Конец': format(state.endsAtUtc),
    'Должность': positionLabels[state.requiredPosition], 'Исполнитель': state.assignedEmployeeName,
    'Статус': shiftStatusLabels[state.status], 'Комментарий': state.notes,
    'Приход': state.actualStartUtc && format(state.actualStartUtc),
    'Уход': state.actualEndUtc && format(state.actualEndUtc),
    'Опоздание': state.latenessMinutes > 0 ? state.latenessMinutes + ' мин' : null,
  };
}

export function ShiftHistory({ id, zone }: { id: string; zone: string }) {
  const [open, setOpen] = useState(false);
  const history = useQuery({ queryKey: ['shift-history', id], enabled: open, staleTime: 0,
    queryFn: ({ signal }) => api<Entry[]>('/shifts/' + id + '/history', { signal }) });
  const date = new Intl.DateTimeFormat('ru-RU', { timeZone: zone, day: 'numeric', month: 'short',
    year: 'numeric', hour: '2-digit', minute: '2-digit' });
  const format = (value: string) => date.format(new Date(value));
  return <details onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>История смены</summary>
    {open && <Stack mt="sm" gap="md">
      {history.isLoading && <Loader size="sm" />}
      {history.isError && <Alert role="alert" color="red">{history.error.message}</Alert>}
      {history.data?.length === 0 && <Text size="sm" c="dimmed">Изменений пока нет.</Text>}
      {history.data?.map(entry => {
        const before = entry.before && fields(entry.before, format);
        const after = fields(entry.after, format);
        return <div key={entry.id}>
          <Text size="sm" fw={600}>{events[entry.event] ?? entry.event}</Text>
          <Text size="xs" c="dimmed">{format(entry.occurredAtUtc)} · {entry.actorName ?? 'Система'}</Text>
          {Object.entries(after).map(([field, value]) => {
            const previous = before?.[field as keyof typeof after] ?? null;
            return previous !== value && <Text key={field} size="sm">{field} · {before && (previous ?? '—') + ' → '}{value ?? '—'}</Text>;
          })}
          {entry.reason && <Text size="sm">Причина · {entry.reason}</Text>}
        </div>;
      })}
    </Stack>}
  </details>;
}
