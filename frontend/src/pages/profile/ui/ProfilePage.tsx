import { useRef } from 'react';
import { Alert, Button, Divider, FileButton, Group, Loader, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { useForm } from '@mantine/form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession, myProfileQuery, setSession, type MyProfile, type Session } from '@/entities/session';
import { positionLabels } from '@/entities/workforce';
import { api } from '@/shared/api';
import { EmployeeAvatar } from '@/shared/ui';
import { confirmPassword, validateNewPassword } from '@/features/change-password';
import { makeAvatar, photoFormats } from '../model/avatar';

function PasswordForm() {
  const form = useForm({
    initialValues: { currentPassword: '', newPassword: '', confirmation: '' },
    validate: {
      currentPassword: value => value ? null : 'Введите текущий пароль',
      newPassword: validateNewPassword,
      confirmation: (value, fields) => confirmPassword(value, fields.newPassword),
    },
  });
  const password = useMutation({
    mutationFn: ({ currentPassword, newPassword }: typeof form.values) =>
      api<void>('/profile/me/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) }),
    onSuccess: () => form.reset(),
  });
  return <form noValidate onChange={() => password.reset()} onSubmit={form.onSubmit(values => password.mutate(values))}>
    <Stack gap="sm">
      <Title order={2} size="h3">Пароль для входа</Title>
      <PasswordInput label="Текущий пароль" required autoComplete="current-password" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть текущий пароль' }} {...form.getInputProps('currentPassword')} />
      <PasswordInput label="Новый пароль" required autoComplete="new-password" description="Минимум 8 символов" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть новый пароль' }} {...form.getInputProps('newPassword')} />
      <PasswordInput label="Повторите пароль" required autoComplete="new-password" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть повтор пароля' }} {...form.getInputProps('confirmation')} />
      {password.isError && <Alert color="red" role="alert">{password.error.message}</Alert>}
      <Group>
        <Button type="submit" variant="default" loading={password.isPending}>Сменить пароль</Button>
        {password.isSuccess && <Text size="sm" role="status">Пароль изменён</Text>}
      </Group>
    </Stack>
  </form>;
}

function ProfileForm({ profile, session }: { profile: MyProfile; session: Session }) {
  const client = useQueryClient();
  const form = useForm({
    initialValues: { fullName: profile.fullName },
    validate: { fullName: value => value.trim() ? null : 'Введите имя и фамилию' },
  });
  function updateProfile(updated: MyProfile) {
    if (getSession()?.accessToken !== session.accessToken) return;
    client.setQueryData(myProfileQuery(session.employeeId).queryKey, updated);
    setSession({ ...session, fullName: updated.fullName });
    void client.invalidateQueries({ predicate: query => query.queryKey[0] !== 'my-profile' });
  }
  const name = useMutation({
    mutationFn: (fullName: string) => api<MyProfile>('/profile/me', { method: 'PATCH', body: JSON.stringify({ fullName: fullName.trim() }) }),
    onSuccess: updated => {
      updateProfile(updated);
      form.setValues({ fullName: updated.fullName });
      form.resetDirty({ fullName: updated.fullName });
    },
  });
  const resetFile = useRef<() => void>(null);
  const photo = useMutation({
    mutationFn: async (file: File) => {
      const image = await makeAvatar(file);
      if (getSession()?.accessToken !== session.accessToken) throw new Error('Сеанс завершён.');
      return api<MyProfile>('/profile/me/avatar', { method: 'PUT', body: JSON.stringify({ image }) });
    },
    onSuccess: updateProfile,
    onSettled: () => resetFile.current?.(),
  });
  const changingProfile = name.isPending || photo.isPending;
  return <Stack gap="lg">
    <Group wrap="nowrap">
      <EmployeeAvatar name={profile.fullName} photo={profile.avatar} size={64} />
      <div style={{ minWidth: 0 }}>
        <Text fw={700} style={{ overflowWrap: 'anywhere' }}>{profile.fullName}</Text>
        <Text c="dimmed" size="sm">{positionLabels[profile.position]}</Text>
      </div>
    </Group>
    <div>
      <Group>
        <FileButton accept={photoFormats} resetRef={resetFile} disabled={changingProfile}
          inputProps={{ 'aria-label': 'Файл фотографии' }} onChange={file => { if (file) photo.mutate(file); }}>
          {props => <Button {...props} variant="light" disabled={changingProfile} loading={photo.isPending}>Выбрать фото</Button>}
        </FileButton>
        {photo.isSuccess && <Text size="sm" role="status">Фото сохранено</Text>}
      </Group>
      {photo.isError && <Alert mt="xs" color="red" role="alert">{photo.error.message}</Alert>}
    </div>
    <form noValidate onChange={() => name.reset()} onSubmit={form.onSubmit(values => name.mutate(values.fullName))}>
      <Stack gap="sm">
        <TextInput label="Имя и фамилия" autoComplete="name" required maxLength={200} disabled={changingProfile} {...form.getInputProps('fullName')} />
        {name.isError && <Alert color="red" role="alert">{name.error.message}</Alert>}
        <Group>
          <Button type="submit" disabled={!form.isDirty() || changingProfile} loading={name.isPending}>Сохранить имя</Button>
          {name.isSuccess && <Text size="sm" role="status">Имя сохранено</Text>}
        </Group>
      </Stack>
    </form>
    <Divider />
    {profile.documents && <Stack gap="xs">
      <Title order={2} size="h3">Мои документы</Title>
      <Text>Медосмотр · {profile.documents.medicalStatus === 'Unknown' ? 'Нет сведений' :
        (profile.documents.medicalStatus === 'Expired' ? 'Просрочен, действовал до ' : 'Действителен до ') +
        (profile.documents.medicalValidUntil ?? '').split('-').reverse().join('.')}</Text>
      <Text>Уровень аттестации · {profile.documents.certificationLevel || 'Нет сведений'}</Text>
      <Text>Последняя проверка · {profile.documents.lastDocumentCheck?.split('-').reverse().join('.') || 'Нет сведений'}</Text>
    </Stack>}
    <PasswordForm />
  </Stack>;
}

export function ProfilePage({ session }: { session: Session }) {
  const profile = useQuery(myProfileQuery(session.employeeId));
  return <Stack component="section" maw={540} gap="xl">
    <Title order={1}>Мой профиль</Title>
    {profile.isPending && <Loader size="sm" role="status" aria-label="Загрузка профиля" />}
    {profile.isError && <Alert color="red" title="Не удалось загрузить профиль" role="alert">
      <Text size="sm">{profile.error.message}</Text>
      <Button mt="sm" size="xs" variant="default" onClick={() => void profile.refetch()}>Повторить</Button>
    </Alert>}
    {profile.data && <ProfileForm key={session.employeeId} profile={profile.data} session={session} />}
  </Stack>;
}
