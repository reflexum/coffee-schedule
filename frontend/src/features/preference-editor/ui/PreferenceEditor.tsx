import { useState } from 'react';
import { Alert, Button, Checkbox, Group, Modal, Radio, SimpleGrid, Stack, Textarea } from '@mantine/core';
import { DatePickerInput, TimePicker, type DatePickerInputProps } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { CalendarDays } from 'lucide-react';
import { useForm } from '@mantine/form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { differenceInCalendarDays, parseISO } from 'date-fns';
import { api } from '@/shared/api';
import { compactLayoutQuery } from '@/shared/lib/layout';
import type { PreferenceType } from '@/entities/preference';

interface PreferenceForm {
  fromDate: string;
  toDate: string;
  type: PreferenceType;
  allDay: boolean;
  startTime: string;
  endTime: string;
  comment: string;
}

interface PreferenceEditorProps {
  initialDate: string;
  onClose: () => void;
  onSaved: (date: string) => void;
}

export function PreferenceEditor({ initialDate, onClose, onSaved }: PreferenceEditorProps) {
  const compact = useMediaQuery(compactLayoutQuery + ', (max-height: 36em)');
  const [calendarOpened, setCalendarOpened] = useState(false);
  const calendarProps: Pick<DatePickerInputProps, 'dropdownType' | 'modalProps' | 'onClick'> = {
    dropdownType: compact ? 'modal' : 'popover',
    onClick: () => setCalendarOpened(!!compact),
    modalProps: {
      title: 'Выберите дату', withCloseButton: true, centered: true,
      yOffset: 8, xOffset: 8,
      closeButtonProps: { 'aria-label': 'Закрыть календарь' },
      transitionProps: { onExit: () => setCalendarOpened(false) },
    },
  };
  const today = new Date().toISOString().slice(0, 10);
  const queryClient = useQueryClient();
  const form = useForm<PreferenceForm>({
    initialValues: {
      fromDate: initialDate, toDate: initialDate, type: 'Preferred', allDay: true,
      startTime: '09:00', endTime: '18:00', comment: '',
    },
    validate: {
      fromDate: value => !value || value < today ? 'Выберите сегодняшнюю или будущую дату' : null,
      toDate: (value, values) => {
        if (!value || value < values.fromDate) return 'Окончание должно быть в день начала или позже';
        return differenceInCalendarDays(parseISO(value), parseISO(values.fromDate)) > 30
          ? 'За раз можно указать период до 31 дня' : null;
      },
      startTime: (value, values) => !values.allDay && !value ? 'Укажите время начала' : null,
      endTime: (value, values) => !values.allDay && (!value || value <= values.startTime)
        ? 'Укажите время позже начала' : null,
    },
  });
  const save = useMutation({
    mutationFn: (values: PreferenceForm) => api('/preferences/my', {
      method: 'POST',
      body: JSON.stringify({
        fromDate: values.fromDate, toDate: values.toDate, type: values.type,
        startTime: values.allDay ? null : values.startTime + ':00',
        endTime: values.allDay ? null : values.endTime + ':00',
        comment: values.comment.trim() || null,
      }),
    }),
    onSuccess: (_, values) => {
      void queryClient.invalidateQueries({ queryKey: ['my-preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['shop-preferences'] });
      void queryClient.invalidateQueries({ queryKey: ['assignment-candidates'] });
      onSaved(values.fromDate);
    },
  });
  return (
    <Modal opened centered title="Новое пожелание" closeOnEscape={!compact || !calendarOpened}
      onClose={() => { if (!save.isPending) onClose(); }}
      closeButtonProps={{ 'aria-label': 'Закрыть форму пожелания' }}>
      <form noValidate onSubmit={form.onSubmit(values => save.mutate(values))}>
        <Stack gap="md">
          <Radio.Group label="Когда готовы работать?" {...form.getInputProps('type')}>
            <Group gap="lg" mt={8}>
              <Radio value="Preferred" label="Хочу выйти" />
              <Radio value="Unavailable" label="Не смогу выйти" />
            </Group>
          </Radio.Group>
          <SimpleGrid cols={{ base: 1, xs: 2 }} spacing="sm">
            <DatePickerInput {...calendarProps} label="С даты" required minDate={today} valueFormat="D MMMM YYYY"
              leftSection={<CalendarDays size={16} />} {...form.getInputProps('fromDate')}
              onChange={value => {
                form.setFieldValue('fromDate', value ?? '');
                if (value && form.values.toDate < value) form.setFieldValue('toDate', value);
              }} />
            <DatePickerInput {...calendarProps} label="По дату включительно" required minDate={form.values.fromDate || today}
              valueFormat="D MMMM YYYY" leftSection={<CalendarDays size={16} />} {...form.getInputProps('toDate')} />
          </SimpleGrid>
          <Checkbox label="Весь день" {...form.getInputProps('allDay', { type: 'checkbox' })} />
          {!form.values.allDay && <SimpleGrid cols={2} spacing="sm">
            <TimePicker withDropdown required label="С" hoursInputLabel="Часы начала" minutesInputLabel="Минуты начала" {...form.getInputProps('startTime')} />
            <TimePicker withDropdown required label="До" hoursInputLabel="Часы окончания" minutesInputLabel="Минуты окончания" {...form.getInputProps('endTime')} />
          </SimpleGrid>}
          <Textarea label="Комментарий" maxLength={300} autosize minRows={2}
            description="Необязательно, до 300 символов" {...form.getInputProps('comment')} />
          {save.isError && <Alert color="red" role="alert">{save.error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={onClose} disabled={save.isPending}>Отмена</Button>
            <Button type="submit" loading={save.isPending}>Сохранить</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}
