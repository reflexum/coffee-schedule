import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ActionIcon, Alert, Button, FileButton, Group, Loader, Modal, Paper, PasswordInput, Stack, Text, TextInput, Title } from '@mantine/core';
import { BadgeCheck, CalendarCheck, Camera, FileText, LockKeyhole, Pencil, Store } from 'lucide-react';
import { useForm } from '@mantine/form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getSession, MedicalSummary, myProfileQuery, setSession, type EmployeeDocuments, type MyProfile, type Session } from '@/entities/session';
import { PersonCard, Workplaces } from '@/entities/workforce';
import { api } from '@/shared/api';
import { confirmPassword, validateNewPassword } from '@/features/change-password';
import { makeAvatar, photoFormats } from '../model/avatar';
import styles from './profile.module.css';

function Documents({ documents }: { documents: EmployeeDocuments }) {
  const { hash } = useLocation();
  const section = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (hash === '#documents') {
      section.current?.focus({ preventScroll: true });
      section.current?.scrollIntoView?.({ block: 'center' });
    }
  }, [hash]);
  return <Paper withBorder className={styles.panel} ref={section} id="documents" role="region" aria-labelledby="documents-title" tabIndex={-1}>
    <Stack gap="md">
      <Group gap="xs">
        <FileText size={20} /><Title id="documents-title" order={2} size="lg">Мои документы</Title>
      </Group>
      <MedicalSummary medical={documents} />
      <div className={styles.documentDetail}>
        <BadgeCheck size={18} />
        <span>Уровень аттестации · {documents.certificationLevel || 'Нет сведений'}</span>
      </div>
      <div className={styles.documentDetail}>
        <CalendarCheck size={18} />
        <span>Последняя проверка · {documents.lastDocumentCheck?.split('-').reverse().join('.') || 'Нет сведений'}</span>
      </div>
    </Stack>
  </Paper>;
}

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
      <PasswordInput label="Текущий пароль" required autoComplete="current-password" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть текущий пароль' }} {...form.getInputProps('currentPassword')} />
      <PasswordInput label="Новый пароль" required autoComplete="new-password" description="Минимум 8 символов" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть новый пароль' }} {...form.getInputProps('newPassword')} />
      <PasswordInput label="Повторите пароль" required autoComplete="new-password" disabled={password.isPending}
        visibilityToggleButtonProps={{ 'aria-label': 'Показать или скрыть повтор пароля' }} {...form.getInputProps('confirmation')} />
      {password.isError && <Alert color="red" role="alert">{password.error.message}</Alert>}
      <Group>
        <Button type="submit" loading={password.isPending}>Сменить пароль</Button>
        {password.isSuccess && <Text size="sm" role="status">Пароль изменён</Text>}
      </Group>
    </Stack>
  </form>;
}

function ProfileForm({ profile, session }: { profile: MyProfile; session: Session }) {
  const client = useQueryClient();
  const [dialog, setDialog] = useState<'name' | 'password' | null>(null);
  const form = useForm({
    initialValues: { fullName: profile.fullName },
    validate: { fullName: value => value.trim() ? null : 'Введите имя и фамилию' },
  });
  async function updateProfile(updated: MyProfile) {
    if (getSession()?.accessToken !== session.accessToken) return;
    client.setQueryData(myProfileQuery(session.employeeId).queryKey, updated);
    await setSession({ ...session, fullName: updated.fullName });
    void client.invalidateQueries({ predicate: query => query.queryKey[0] !== 'my-profile' });
  }
  const name = useMutation({
    mutationFn: (fullName: string) => api<MyProfile>('/profile/me', { method: 'PATCH', body: JSON.stringify({ fullName: fullName.trim() }) }),
    onSuccess: async updated => {
      await updateProfile(updated);
      form.setValues({ fullName: updated.fullName });
      form.resetDirty({ fullName: updated.fullName });
      setDialog(null);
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
  return <>
    <div className={styles.heading}>
      <Title order={1}>Мой профиль</Title>
      <Button variant="default" size="xs" leftSection={<LockKeyhole size={15} />} onClick={() => setDialog('password')}>
        Пароль
      </Button>
    </div>
    <div>
      <PersonCard person={profile}
        photoAction={<FileButton accept={photoFormats} resetRef={resetFile} disabled={changingProfile}
          inputProps={{ 'aria-label': 'Файл фотографии' }} onChange={file => {
            if (file) { name.reset(); photo.mutate(file); }
          }}>
          {props => <ActionIcon {...props} aria-label="Выбрать фото" title="Выбрать фото" radius="xl"
            disabled={changingProfile} loading={photo.isPending}><Camera size={19} /></ActionIcon>}
        </FileButton>}
        nameAction={<ActionIcon aria-label="Изменить имя" title="Изменить имя" radius="xl" size="lg"
          disabled={changingProfile} onClick={() => {
            photo.reset();
            name.reset();
            form.setValues({ fullName: profile.fullName });
            form.resetDirty({ fullName: profile.fullName });
            form.clearErrors();
            setDialog('name');
          }}><Pencil size={17} /></ActionIcon>} />
      {name.isSuccess && <Text mt="xs" c="forest" size="sm" role="status">Имя сохранено</Text>}
      {photo.isSuccess && <Text mt="xs" c="forest" size="sm" role="status">Фото сохранено</Text>}
      {photo.isError && <Alert mt="xs" color="red" role="alert">{photo.error.message}</Alert>}
    </div>
    <div className={styles.overview}>
      {profile.documents && <Documents documents={profile.documents} />}
      <Paper withBorder className={styles.panel}>
        <Stack gap="md">
          <Group gap="xs"><Store size={20} /><Title order={2} size="lg">Мои кофейни</Title></Group>
          <Workplaces shops={profile.shops ?? []} primaryId={profile.primaryCoffeeShopId} />
        </Stack>
      </Paper>
    </div>
    <Modal opened={dialog === 'name'} title="Изменить имя" centered closeButtonProps={{ 'aria-label': 'Закрыть' }}
      onClose={() => { if (!name.isPending) setDialog(null); }}>
      <form noValidate onChange={() => name.reset()} onSubmit={form.onSubmit(values => name.mutate(values.fullName))}>
        <Stack gap="sm">
          <TextInput label="Имя и фамилия" autoComplete="name" required data-autofocus maxLength={200}
            disabled={changingProfile} {...form.getInputProps('fullName')} />
          {name.isError && <Alert color="red" role="alert">{name.error.message}</Alert>}
          <Button type="submit" disabled={!form.isDirty() || changingProfile} loading={name.isPending}>Сохранить имя</Button>
        </Stack>
      </form>
    </Modal>
    <Modal opened={dialog === 'password'} title="Пароль для входа" onClose={() => setDialog(null)} centered
      closeButtonProps={{ 'aria-label': 'Закрыть' }}>
      <PasswordForm />
    </Modal>
  </>;
}

export function ProfilePage({ session }: { session: Session }) {
  const profile = useQuery({ ...myProfileQuery(session.employeeId), refetchOnMount: 'always' });
  return <Stack component="section" maw={960} gap="lg">
    {!profile.data && <Title order={1}>Мой профиль</Title>}
    {profile.isPending && <Loader size="sm" role="status" aria-label="Загрузка профиля" />}
    {profile.isError && <Alert color="red" title="Не удалось загрузить профиль" role="alert">
      <Text size="sm">{profile.error.message}</Text>
      <Button mt="sm" size="xs" variant="default" onClick={() => void profile.refetch()}>Повторить</Button>
    </Alert>}
    {profile.data && <ProfileForm key={session.employeeId} profile={profile.data} session={session} />}
  </Stack>;
}
