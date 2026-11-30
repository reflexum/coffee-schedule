import { useState, type FormEventHandler, type ReactNode } from 'react';
import { Alert, Autocomplete, Button, Group, Modal, PasswordInput, Select, SimpleGrid, Stack, TextInput } from '@mantine/core';
import { TimePicker } from '@mantine/dates';
import { isEmail, isNotEmpty, useForm } from '@mantine/form';
import { useMutation } from '@tanstack/react-query';
import { positionLabels, type CoffeeShop, type Employee } from '@/entities/workforce';
import { api } from '@/shared/api';

type DialogProps = {
  onClose: () => void;
  onSaved: (message: string) => void;
};

type FormDialogProps = {
  title: string;
  submitLabel: string;
  pending: boolean;
  error: Error | null;
  onClose: () => void;
  onSubmit: FormEventHandler<HTMLFormElement>;
  children: ReactNode;
  disabled?: boolean;
};

function FormDialog({ title, submitLabel, pending, error, onClose, onSubmit, children, disabled }: FormDialogProps) {
  function close() {
    if (!pending) onClose();
  }
  return (
    <Modal opened onClose={close} title={title} centered>
      <form onSubmit={onSubmit}>
        <Stack gap="md">
          {children}
          {error && <Alert color="red" role="alert">{error.message}</Alert>}
          <Group justify="flex-end">
            <Button variant="default" onClick={close} disabled={pending}>Отмена</Button>
            <Button type="submit" loading={pending} disabled={disabled}>{submitLabel}</Button>
          </Group>
        </Stack>
      </form>
    </Modal>
  );
}

export function EmployeeForm({ shops, initialShopId, onClose, onSaved }: DialogProps & {
  shops: CoffeeShop[]; initialShopId?: string;
}) {
  const form = useForm({
    initialValues: {
      fullName: '', email: '', phone: '', position: 'Barista',
      primaryCoffeeShopId: initialShopId ?? null, password: '',
    },
    validate: {
      fullName: isNotEmpty('Введите имя сотрудника'),
      email: isEmail('Введите корректную почту'),
      phone: (value) => value.replace(/\D/g, '').length < 10 ? 'Введите номер с кодом города или страны' : null,
      password: (value) => value && value.length < 8 ? 'Нужно минимум 8 символов' : null,
    },
  });
  const save = useMutation({
    mutationFn: (values: typeof form.values) => api<Employee>('/employees', {
      method: 'POST',
      body: JSON.stringify({ ...values, password: values.password || null }),
    }),
    onSuccess: (employee) => onSaved(`Сотрудник ${employee.fullName} добавлен`),
  });
  return (
    <FormDialog title="Новый сотрудник" submitLabel="Добавить сотрудника" onClose={onClose}
      pending={save.isPending} error={save.error} onSubmit={form.onSubmit((values) => save.mutate(values))}>
      <TextInput label="ФИО" required autoComplete="name" maxLength={200} {...form.getInputProps('fullName')} />
      <TextInput label="Почта" required type="email" autoComplete="email" maxLength={256} {...form.getInputProps('email')} />
      <TextInput label="Телефон" required type="tel" autoComplete="tel" maxLength={32} {...form.getInputProps('phone')} />
      <Select label="Должность" required allowDeselect={false}
        data={Object.entries(positionLabels).map(([value, label]) => ({ value, label }))}
        {...form.getInputProps('position')} />
      <Select label="Основная кофейня" placeholder="Без основной кофейни" searchable clearable
        data={shops.filter((shop) => shop.isActive).map((shop) => ({ value: shop.id, label: shop.name }))}
        nothingFoundMessage="Подходящих кофеен нет" {...form.getInputProps('primaryCoffeeShopId')} />
      <PasswordInput label="Пароль для входа" autoComplete="new-password" description="От 8 символов"
        {...form.getInputProps('password')} />
    </FormDialog>
  );
}

function supportsZone(zone: string) {
  try {
    Intl.DateTimeFormat('ru', { timeZone: zone.trim() });
    return true;
  } catch {
    return false;
  }
}

export function ShopForm({ onClose, onSaved }: DialogProps) {
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const zones = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : [localZone];
  const form = useForm({
    initialValues: { name: '', address: '', timeZoneId: localZone, openingTime: '08:00', closingTime: '20:00' },
    validate: {
      name: isNotEmpty('Введите название кофейни'),
      address: isNotEmpty('Введите адрес'),
      timeZoneId: (value) => supportsZone(value) ? null : 'Укажите часовой пояс, например Europe/Moscow',
      openingTime: isNotEmpty('Укажите время открытия'),
      closingTime: (value, values) => !value ? 'Укажите время закрытия'
        : value.slice(0, 5) === values.openingTime.slice(0, 5) ? 'Время открытия и закрытия должно отличаться' : null,
    },
  });
  const save = useMutation({
    mutationFn: (values: typeof form.values) => api<CoffeeShop>('/shops', {
      method: 'POST',
      body: JSON.stringify({ ...values, timeZoneId: values.timeZoneId.trim(),
        openingTime: values.openingTime.slice(0, 5) + ':00', closingTime: values.closingTime.slice(0, 5) + ':00' }),
    }),
    onSuccess: (shop) => onSaved(`Кофейня «${shop.name}» добавлена`),
  });
  return (
    <FormDialog title="Новая кофейня" submitLabel="Добавить кофейню" onClose={onClose}
      pending={save.isPending} error={save.error} onSubmit={form.onSubmit((values) => save.mutate(values))}>
      <TextInput label="Название" required maxLength={150} {...form.getInputProps('name')} />
      <TextInput label="Адрес" required maxLength={300} {...form.getInputProps('address')} />
      <Autocomplete label="Часовой пояс" required data={[...new Set([localZone, 'UTC', ...zones])]} limit={12}
        {...form.getInputProps('timeZoneId')} />
      <SimpleGrid cols={2}>
        <TimePicker label="Открытие" hoursInputLabel="Часы открытия" minutesInputLabel="Минуты открытия" withDropdown required {...form.getInputProps('openingTime')} />
        <TimePicker label="Закрытие" hoursInputLabel="Часы закрытия" minutesInputLabel="Минуты закрытия" withDropdown required {...form.getInputProps('closingTime')} />
      </SimpleGrid>
    </FormDialog>
  );
}

type AccessProps = DialogProps & (
  | { employee: Employee; shops: CoffeeShop[] }
  | { shop: CoffeeShop; employees: Employee[] }
);

export function ShopAccessForm(props: AccessProps) {
  const [selection, setSelection] = useState<string | null>(null);
  const choosingShop = 'employee' in props;
  const options = choosingShop
    ? props.shops.filter(shop => shop.isActive && !props.employee.accessibleCoffeeShopIds.includes(shop.id))
      .map(shop => ({ value: shop.id, label: shop.name }))
    : props.employees.filter(person => person.isActive && !person.accessibleCoffeeShopIds.includes(props.shop.id))
      .map(person => ({ value: person.id, label: person.fullName }));
  const save = useMutation({
    mutationFn: (id: string) => {
      const shopId = choosingShop ? id : props.shop.id;
      const employeeId = choosingShop ? props.employee.id : id;
      return api<void>(`/employees/${employeeId}/shops/${shopId}`, { method: 'POST' });
    },
    onSuccess: () => props.onSaved('Сотрудник закреплён за кофейней'),
  });
  return (
    <FormDialog title={choosingShop ? 'Закрепить за кофейней · ' + props.employee.fullName : 'Закрепить сотрудника · ' + props.shop.name}
      submitLabel="Закрепить" disabled={!selection} pending={save.isPending} error={save.error} onClose={props.onClose}
      onSubmit={event => { event.preventDefault(); if (selection) save.mutate(selection); }}>
      <Select label={choosingShop ? 'Кофейня' : 'Сотрудник'} placeholder={choosingShop ? 'Выберите кофейню' : 'Выберите сотрудника'}
        searchable required value={selection} onChange={setSelection} data={options} nothingFoundMessage="Совпадений не найдено" />
    </FormDialog>
  );
}
