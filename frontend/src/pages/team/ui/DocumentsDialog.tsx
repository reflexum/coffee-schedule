import { useState } from 'react';
import { Alert, Button, Group, Loader, Modal, Stack, Text, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { useForm } from '@mantine/form';
import { useMediaQuery } from '@mantine/hooks';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, isValid, parse } from 'date-fns';
import { BadgeCheck, CalendarDays } from 'lucide-react';
import { MedicalSummary, type EmployeeDocuments } from '@/entities/session';
import { swapQueryKey } from '@/entities/shift-swap';
import type { Employee } from '@/entities/workforce';
import { api } from '@/shared/api';
import styles from './team.module.css';

type DocumentFields = Pick<EmployeeDocuments, 'medicalValidUntil' | 'lastDocumentCheck' | 'certificationLevel'>;

function parseDocumentDate(input: string) {
  const date = parse(input, 'dd.MM.yyyy', new Date());
  return isValid(date) && format(date, 'dd.MM.yyyy') === input ? format(date, 'yyyy-MM-dd') : null;
}

// A cleared date is null. Keep incomplete input distinct so it cannot erase a saved date.
function validateDate(value: string | null) {
  return value === '' ? 'Укажите дату в формате ДД.ММ.ГГГГ' : null;
}

function DocumentsForm({ documents, pending, onSave }: {
  documents: EmployeeDocuments; pending: boolean; onSave: (values: DocumentFields) => void;
}) {
  const touch = useMediaQuery('(pointer: coarse)');
  const [typing, setTyping] = useState(false);
  const form = useForm({
    initialValues: {
      medicalValidUntil: documents.medicalValidUntil,
      lastDocumentCheck: documents.lastDocumentCheck,
      certificationLevel: documents.certificationLevel ?? '',
    },
    validateInputOnBlur: true,
    validate: { medicalValidUntil: validateDate, lastDocumentCheck: validateDate },
  });

  function dateField(field: 'medicalValidUntil' | 'lastDocumentCheck', label: string) {
    const props = { label, disabled: pending, ...form.getInputProps(field) };
    if (touch) return <TextInput type="date" {...props} value={form.values[field] ?? ''}
      onChange={event => form.setFieldValue(field, event.currentTarget.value || null)} />;
    return <DateInput {...props} value={form.values[field] || null} locale="ru" valueFormat="DD.MM.YYYY"
      popoverProps={{ disabled: pending || typing }}
      onInput={() => setTyping(true)} onClick={() => setTyping(false)} onFocus={() => setTyping(false)}
      leftSection={<CalendarDays size={16} />} placeholder="ДД.ММ.ГГГГ" clearable allowDeselect={false} fixOnBlur={false}
      clearButtonProps={{ 'aria-label': 'Очистить дату' }} dateParser={input => {
        const date = parseDocumentDate(input);
        if (!date) form.setFieldValue(field, '');
        return date;
      }} />;
  }

  return <form onSubmit={form.onSubmit(values => onSave(values))}>
    <Stack gap="md">
      <Group gap="xs">
        <Text fw={700} size="sm">Медкнижка</Text>
        <MedicalSummary medical={documents} compact />
      </Group>
      {dateField('medicalValidUntil', 'Медосмотр действителен до')}
      <Text size="xs" c="dimmed" mt="-.5rem">Дата включительно. За 14 дней до окончания срока сотрудник увидит напоминание.</Text>
      <TextInput label="Уровень аттестации" placeholder="Например, Бариста II" maxLength={100}
        leftSection={<BadgeCheck size={16} />} disabled={pending} {...form.getInputProps('certificationLevel')} />
      {dateField('lastDocumentCheck', 'Дата последней проверки')}
      <Button type="submit" disabled={!form.isDirty()} loading={pending}>Сохранить документы</Button>
    </Stack>
  </form>;
}

export function DocumentsDialog({ employee, onClose, onSaved }: { employee: Employee; onClose: () => void; onSaved: () => void }) {
  const path = '/employees/' + employee.id + '/documents';
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ['employee-documents', employee.id], queryFn: ({ signal }) => api<EmployeeDocuments>(path, { signal }),
    gcTime: 0, refetchOnWindowFocus: false,
  });
  const mutation = useMutation({
    mutationFn: (values: DocumentFields) => api<EmployeeDocuments>(path, { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: updated => {
      client.setQueryData(['employee-documents', employee.id], updated);
      for (const queryKey of [['my-profile'], ['notifications'], swapQueryKey]) void client.invalidateQueries({ queryKey });
      onSaved();
    },
  });
  return <Modal opened centered xOffset={8} title={'Документы · ' + employee.fullName} onClose={() => { if (!mutation.isPending) onClose(); }}
    classNames={{ title: styles.documentTitle }} closeButtonProps={{ 'aria-label': 'Закрыть документы', disabled: mutation.isPending }}>
    {query.isPending && <Loader size="sm" aria-label="Загрузка документов" />}
    {query.isError && <Alert role="alert" color="red" title="Не удалось загрузить документы">
      <Text size="sm">{query.error.message}</Text>
      <Button variant="default" mt="sm" onClick={() => void query.refetch()}>Повторить</Button>
    </Alert>}
    {query.data && <DocumentsForm documents={query.data} pending={mutation.isPending} onSave={mutation.mutate} />}
    {mutation.isError && <Alert color="red" mt="sm" role="alert">{mutation.error.message}</Alert>}
  </Modal>;
}
