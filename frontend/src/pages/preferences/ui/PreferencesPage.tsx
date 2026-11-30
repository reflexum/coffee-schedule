import { useState } from 'react';
import { ActionIcon, Alert, Button, Group, Modal, Skeleton, Stack, Text, Title } from '@mantine/core';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, endOfMonth, format, parseISO, startOfMonth } from 'date-fns';
import { ru } from 'date-fns/locale';
import { CalendarDays, ChevronLeft, ChevronRight, CircleMinus, Plus, Sun, Trash2 } from 'lucide-react';
import { api } from '@/shared/api';
import type { ShiftPreference } from '@/entities/preference';
import { PreferenceEditor } from '@/features/preference-editor';
import css from './preferences.module.css';

function dateLabel(date: string) {
  return format(parseISO(date), 'd MMMM, EEEE', { locale: ru });
}

function interval(pref: ShiftPreference) {
  return pref.startTime && pref.endTime ? pref.startTime.slice(0, 5) + ' — ' + pref.endTime.slice(0, 5) : 'Весь день';
}

export function PreferencesPage() {
  const [month, setMonth] = useState(() => startOfMonth(new Date()));
  const [adding, setAdding] = useState(false);
  const [selected, setSelected] = useState<ShiftPreference | null>(null);
  const [lastAction, setLastAction] = useState('');
  const from = format(month, 'yyyy-MM-dd');
  const to = format(endOfMonth(month), 'yyyy-MM-dd');
  const today = new Date().toISOString().slice(0, 10);
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ['my-preferences', from],
    queryFn: ({ signal }) => api<ShiftPreference[]>(`/preferences/my?from=${from}&to=${to}`, { signal }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api<void>('/preferences/my/' + id, { method: 'DELETE' }),
    onSuccess: () => {
      setSelected(null);
      setLastAction('Пожелание удалено');
      void queryClient.invalidateQueries({ queryKey: ['my-preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['shop-preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['assignment-candidates'] });
    },
  });
  function changeMonth(value: Date) {
    setMonth(startOfMonth(value));
    setLastAction('');
  }
  return (
    <section className={css.page}>
      <div className={css.heading}>
        <Title order={1}>Мои пожелания</Title>
        <Button leftSection={<Plus size={17} />} onClick={() => { setLastAction(''); setAdding(true); }}>Добавить пожелание</Button>
      </div>
      <div className={css.toolbar}>
        <h2>{format(month, 'LLLL yyyy', { locale: ru })}</h2>
        <Group gap={4} wrap="nowrap">
          <ActionIcon size="lg" variant="subtle" aria-label="Предыдущий месяц" onClick={() => changeMonth(addMonths(month, -1))}><ChevronLeft size={19} /></ActionIcon>
          <Button variant="default" size="xs" onClick={() => changeMonth(new Date())}>Этот месяц</Button>
          <ActionIcon size="lg" variant="subtle" aria-label="Следующий месяц" onClick={() => changeMonth(addMonths(month, 1))}><ChevronRight size={19} /></ActionIcon>
        </Group>
      </div>
      {lastAction && <Text c="green.9" role="status" size="sm" py="xs">{lastAction}</Text>}
      {query.isLoading && <Skeleton height={100} mt="md" role="status" aria-label="Загрузка пожеланий" />}
      {query.isError && <Alert mt="md" color="red" title="Не удалось загрузить пожелания" role="alert">
        <Text size="sm">{query.error.message}</Text>
        <Button variant="default" size="xs" mt="sm" onClick={() => query.refetch()}>Повторить</Button>
      </Alert>}
      {query.data?.length === 0 && <div className={css.empty}>
        <CalendarDays size={28} strokeWidth={1.4} aria-hidden />
        <Text fw={600}>На этот месяц пожеланий нет</Text>
        <Text size="sm" c="dimmed">Укажите, когда хотите выйти или будете недоступны.</Text>
      </div>}
      {query.data && query.data.length > 0 && <ul className={css.rows}>
        {query.data.map(pref => (
          <li key={pref.id}>
            <div className={css.date}>
              <strong>{format(parseISO(pref.date), 'd MMMM', { locale: ru })}</strong>
              <span>{format(parseISO(pref.date), 'EEEE', { locale: ru })}</span>
            </div>
            <div className={css.content}>
              <div className={css.kind} data-unavailable={pref.type === 'Unavailable' || undefined}>
                {pref.type === 'Preferred' ? <Sun size={17} aria-hidden /> : <CircleMinus size={17} aria-hidden />}
                {pref.type === 'Preferred' ? 'Хочу выйти' : 'Не смогу выйти'}
              </div>
              <Text size="sm">{interval(pref)}</Text>
              {pref.comment && <p>{pref.comment}</p>}
            </div>
            <ActionIcon variant="subtle" color="gray" size="lg" aria-label={`Удалить пожелание на ${dateLabel(pref.date)}, ${interval(pref)}`}
              onClick={() => { remove.reset(); setSelected(pref); }}>
              <Trash2 size={16} />
            </ActionIcon>
          </li>
        ))}
      </ul>}
      {adding && <PreferenceEditor initialDate={from > today ? from : today} onClose={() => setAdding(false)}
        onSaved={date => { setMonth(startOfMonth(parseISO(date))); setAdding(false); setLastAction('Пожелание сохранено'); }} />}
      {selected && <Modal opened centered onClose={() => { if (!remove.isPending) setSelected(null); }} title="Удалить пожелание?"
        closeButtonProps={{ 'aria-label': 'Закрыть подтверждение' }}>
        <Stack>
          <Text>{dateLabel(selected.date)} · {interval(selected)} · {selected.type === 'Preferred' ? 'Хочу выйти' : 'Не смогу выйти'}</Text>
          {remove.isError && <Alert color="red" role="alert">{remove.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={() => setSelected(null)} disabled={remove.isPending}>Оставить</Button>
            <Button color="red" onClick={() => remove.mutate(selected.id)} loading={remove.isPending}>Удалить</Button>
          </Group>
        </Stack>
      </Modal>}
    </section>
  );
}
