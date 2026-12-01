import { Alert, Button, Loader, Modal, Stack, TextInput } from '@mantine/core';
import { DateInput } from '@mantine/dates';
import { format, isValid, parse } from 'date-fns';
import { useForm } from '@mantine/form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { EmployeeDocuments } from '@/entities/session';
import type { Employee } from '@/entities/workforce';
import { api } from '@/shared/api';

function parseDocumentDate(input: string) {
  const date = parse(input, 'dd.MM.yyyy', new Date());
  return isValid(date) && format(date, 'dd.MM.yyyy') === input ? format(date, 'yyyy-MM-dd') : null;
}

function DocumentsForm({ documents, path, onSaved }: { documents: EmployeeDocuments; path: string; onSaved: () => void }) {
  const form = useForm({ initialValues: {
    medicalValidUntil: documents.medicalValidUntil,
    lastDocumentCheck: documents.lastDocumentCheck,
    certificationLevel: documents.certificationLevel ?? '',
  } });
  const mutation = useMutation({
    mutationFn: (values: typeof form.values) => api<EmployeeDocuments>(path, { method: 'PUT', body: JSON.stringify(values) }),
    onSuccess: onSaved,
  });
  return <form onSubmit={form.onSubmit(values => mutation.mutate(values))}>
    <Stack>
      <DateInput label="Медосмотр действителен до" locale="ru" valueFormat="DD.MM.YYYY" placeholder="ДД.ММ.ГГГГ" dateParser={parseDocumentDate} clearable {...form.getInputProps('medicalValidUntil')} />
      <TextInput label="Уровень аттестации" maxLength={100} {...form.getInputProps('certificationLevel')} />
      <DateInput label="Дата последней проверки" locale="ru" valueFormat="DD.MM.YYYY" placeholder="ДД.ММ.ГГГГ" dateParser={parseDocumentDate} clearable {...form.getInputProps('lastDocumentCheck')} />
      {mutation.isError && <Alert color="red" role="alert">{mutation.error.message}</Alert>}
      <Button type="submit" disabled={!form.isDirty()} loading={mutation.isPending}>Сохранить документы</Button>
    </Stack>
  </form>;
}

export function DocumentsDialog({ employee, onClose, onSaved }: { employee: Employee; onClose: () => void; onSaved: () => void }) {
  const path = '/employees/' + employee.id + '/documents';
  const client = useQueryClient();
  const query = useQuery({ queryKey: ['employee-documents', employee.id], queryFn: ({ signal }) => api<EmployeeDocuments>(path, { signal }) });
  return <Modal opened centered title={'Документы · ' + employee.fullName} onClose={onClose}>
    {query.isPending && <Loader size="sm" aria-label="Загрузка документов" />}
    {query.isError && <Alert role="alert" color="red">{query.error.message}</Alert>}
    {query.data && <DocumentsForm documents={query.data} path={path} onSaved={() => {
      void client.invalidateQueries({ queryKey: ['employee-documents', employee.id] });
      void client.invalidateQueries({ queryKey: ['my-profile', employee.id] });
      onSaved();
    }} />}
  </Modal>;
}
