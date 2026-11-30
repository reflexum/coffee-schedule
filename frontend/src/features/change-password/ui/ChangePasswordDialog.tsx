import { useState } from 'react';
import { Alert, Button, Group, Modal, PasswordInput, Stack, Text } from '@mantine/core';
import { useForm } from '@mantine/form';
import { api } from '@/shared/api';

interface Props {
  employeeId: string;
  fullName: string;
  onClose: () => void;
}

export function ChangePasswordDialog({ employeeId, fullName, onClose }: Props) {
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const form = useForm({
    initialValues: { password: '', confirmation: '' },
    validate: {
      password: value => value.length < 8 || !value.trim() ? 'Введите пароль длиной от 8 символов' : null,
      confirmation: (value, fields) => value !== fields.password || !value ? 'Пароли должны совпадать' : null,
    },
  });

  async function save(password: string) {
    setBusy(true);
    setError('');
    try {
      await api<void>(`/employees/${employeeId}/password`, {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      form.reset();
      setSaved(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Не удалось сохранить пароль.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal opened centered title="Пароль для входа" onClose={() => { if (!busy) onClose(); }}
      closeButtonProps={{ 'aria-label': 'Закрыть форму пароля' }}>
      {saved ? <Stack>
        <Text role="status">Новый пароль сохранён.</Text>
        <Group justify="flex-end"><Button onClick={onClose}>Готово</Button></Group>
      </Stack> : (
        <form noValidate onSubmit={form.onSubmit(values => save(values.password))}>
          <Stack>
            <Text size="sm">{fullName}</Text>
            <PasswordInput label="Новый пароль" required autoComplete="new-password"
              visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть новый пароль' }}
              description="Минимум 8 символов" {...form.getInputProps('password')} />
            <PasswordInput label="Повторите пароль" required autoComplete="new-password"
              visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть повтор пароля' }}
              {...form.getInputProps('confirmation')} />
            {error && <Alert color="red" role="alert">{error}</Alert>}
            <Group justify="flex-end">
              <Button variant="default" disabled={busy} onClick={onClose}>Отмена</Button>
              <Button type="submit" loading={busy}>Сохранить</Button>
            </Group>
          </Stack>
        </form>
      )}
    </Modal>
  );
}
