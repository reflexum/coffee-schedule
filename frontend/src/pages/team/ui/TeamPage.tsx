import { useState } from 'react';
import { Alert, Button, Group, Loader, Stack, Tabs, Text, TextInput, Title } from '@mantine/core';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, Clock3, Coffee, Plus, Search, UserRoundPlus, UsersRound } from 'lucide-react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useSession } from '@/entities/session';
import { workforceQueryKeys, type CoffeeShop, type Employee } from '@/entities/workforce';
import { ChangePasswordDialog } from '@/features/change-password';
import { api } from '@/shared/api';
import { EmployeeForm, ShopAccessForm, ShopForm } from './DirectoryForms';
import { type RosterGroup, employeeCount, findEmployee } from '../model/roster';
import { DocumentsDialog } from './DocumentsDialog';
import { EmployeeProfile } from './EmployeeProfile';
import { MedicalRoster } from './MedicalRoster';
import { ShopRoster } from './ShopRoster';
import styles from './team.module.css';

type Form =
  | { kind: 'shop' }
  | { kind: 'employee'; primaryShopId?: string }
  | { kind: 'shopAccess'; employee: Employee }
  | { kind: 'addExisting'; shop: CoffeeShop }
  | { kind: 'person' | 'documents' | 'password'; employee: Employee };

function DirectoryError({ title, message, retry }: { title: string; message: string; retry: () => void }) {
  return <Alert color="red" title={title} role="alert">
    <Text size="sm">{message}</Text>
    <Button size="compact-sm" variant="subtle" onClick={retry}>Повторить</Button>
  </Alert>;
}

export function TeamPage() {
  const session = useSession();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const canManage = session?.position === 'Manager';
  const canView = canManage || session?.position === 'ShiftLead';
  const medicalView = canManage && params.get('view') === 'medical';
  const client = useQueryClient();
  const [search, setSearch] = useState('');
  const [groupId, setGroupId] = useState<string | null>(null);
  const [rosterSearch, setRosterSearch] = useState('');
  const [form, setForm] = useState<Form | null>(null);
  const [message, setMessage] = useState('');

  const shops = useQuery({
    queryKey: ['shops'], queryFn: ({ signal }) => api<CoffeeShop[]>('/shops', { signal }), enabled: canView,
  });
  const employees = useQuery({
    queryKey: workforceQueryKeys.employees, queryFn: ({ signal }) => api<Employee[]>('/employees', { signal }), enabled: canView,
  });

  if (!canView) return <Alert color="orange">Справочник доступен управляющему и менеджеру смены.</Alert>;

  const allShops = shops.data ?? [];
  const people = employees.data ?? [];
  const active = people.filter(person => person.isActive);
  const reminders = active.filter(person => person.medical?.medicalReminder).length;
  const groups: RosterGroup[] = allShops.map(shop => ({
    id: shop.id, name: shop.name, shop, people: people.filter(person => person.accessibleCoffeeShopIds.includes(shop.id)),
  }));
  const unassigned = people.filter(person => person.accessibleCoffeeShopIds.length === 0);
  if (unassigned.length > 0 || groupId === 'unassigned') {
    groups.push({ id: 'unassigned', name: 'Без закрепления', people: unassigned });
  }

  const query = search.trim().toLocaleLowerCase('ru');
  const matchesShop = (group: RosterGroup) =>
    [group.name, group.shop?.address ?? ''].some(value => value.toLocaleLowerCase('ru').includes(query));
  const visible = groups.filter(group => matchesShop(group) || group.people.some(person => findEmployee(person, query)));
  const activeGroup = groups.find(group => group.id === groupId);
  const ready = !!shops.data && !!employees.data;

  function openGroup(group: RosterGroup) {
    setRosterSearch(matchesShop(group) ? '' : search.trim());
    setMessage('');
    setGroupId(group.id);
  }

  const personActions = {
    onGrant: (employee: Employee) => setForm({ kind: 'shopAccess', employee }),
    onDocuments: (employee: Employee) => {
      setMessage('');
      setForm({ kind: 'documents', employee });
    },
    onPassword: (employee: Employee) => {
      if (employee.id === session?.employeeId) void navigate('/profile');
      else setForm({ kind: 'password', employee });
    },
  };

  function saved(text: string) {
    setMessage(text);
    if (form?.kind !== 'documents') {
      setSearch('');
      setRosterSearch('');
    }
    const changedLists = form?.kind === 'shop'
      ? [['shops']]
      : [workforceQueryKeys.employees, ['shop-preferences'], ['assignment-candidates']];
    for (const queryKey of changedLists) void client.invalidateQueries({ queryKey });
    setForm(null);
  }

  const directory = <Stack gap="lg">
      <TextInput type="search" aria-label="Поиск по кофейням и сотрудникам" leftSection={<Search size={17} />}
        value={search} onChange={event => setSearch(event.currentTarget.value)} placeholder="Кофейня, адрес или сотрудник" className={styles.search} />
      {ready && visible.length > 0 && <ul className={styles.shops} aria-label="Кофейни и их команды">
        {visible.map(group => (
          <li key={group.id}>
            <button type="button" className={styles.shop} onClick={() => openGroup(group)} aria-haspopup="dialog">
              <span className={styles.iconWrap}>{group.shop ? <Coffee size={23} strokeWidth={1.6} /> : <UsersRound size={22} strokeWidth={1.6} />}</span>
              <span className={styles.identity}>
                <strong>{group.name}</strong>
                <span>{group.shop?.address ?? 'Сотрудники без кофейни'}</span>
              </span>
              <span className={styles.hours}>{group.shop && <>
                <Clock3 size={14} /><span>{group.shop.openingTime.slice(0, 5)}–{group.shop.closingTime.slice(0, 5)}</span>
                {!group.shop.isActive && <span>Неактивна</span>}
              </>}</span>
              <span className={styles.count}><UsersRound size={15} />{employeeCount(group.people.length)}</span>
              <ChevronRight className={styles.chevron} size={18} />
            </button>
          </li>
        ))}
      </ul>}
      {ready && !visible.length && <Stack align="center" gap="sm" className={styles.empty}>
        <Coffee size={27} strokeWidth={1.5} />
        <strong>{query ? 'Совпадений не найдено' : 'Кофеен пока нет'}</strong>
        {query && <Button size="xs" variant="subtle" onClick={() => setSearch('')}>Сбросить поиск</Button>}
      </Stack>}
    </Stack>;

  return (
    <section className={styles.page}>
      <header className={styles.header}>
        <Title order={1}>Команда</Title>
        {canManage && !medicalView && <Group gap="xs" className={styles.controls}>
          <Button variant="default" leftSection={<UserRoundPlus size={16} />} onClick={() => setForm({ kind: 'employee' })}>Новый сотрудник</Button>
          <Button leftSection={<Plus size={16} />} onClick={() => setForm({ kind: 'shop' })}>Добавить кофейню</Button>
        </Group>}
      </header>

      {message && !activeGroup && <Alert color="forest" role="status" withCloseButton onClose={() => setMessage('')}>{message}</Alert>}
      {shops.isError && <DirectoryError title="Не удалось загрузить кофейни" message={shops.error.message} retry={() => void shops.refetch()} />}
      {employees.isError && <DirectoryError title="Не удалось загрузить команду" message={employees.error.message} retry={() => void employees.refetch()} />}
      {(shops.isPending || employees.isPending) && <Group role="status"><Loader size="sm" /><Text size="sm">Загружаем команду…</Text></Group>}

      {canManage ? <Tabs keepMounted={false} value={medicalView ? 'medical' : 'shops'} onChange={view => {
        setMessage('');
        setParams(view === 'medical' ? { view } : {}, { replace: true });
      }}>
        <Tabs.List mb="lg" aria-label="Разделы команды">
          <Tabs.Tab value="shops">Кофейни</Tabs.Tab>
          <Tabs.Tab value="medical" rightSection={reminders > 0 && <span className={styles.reminders}
            aria-label={`Требуют внимания · ${reminders}`}>{reminders}</span>}>Медкнижки</Tabs.Tab>
        </Tabs.List>
        <Tabs.Panel value="shops">{directory}</Tabs.Panel>
        <Tabs.Panel value="medical">
          {ready && <MedicalRoster people={active} shops={allShops} onEdit={personActions.onDocuments} />}
        </Tabs.Panel>
      </Tabs> : directory}

      {activeGroup && !form && <ShopRoster group={activeGroup} shops={allShops} canManage={canManage}
        canAssign={!!activeGroup.shop?.isActive && people.some(person => person.isActive && !person.accessibleCoffeeShopIds.includes(activeGroup.id))}
        search={rosterSearch} onSearch={setRosterSearch} message={message} onClose={() => setGroupId(null)}
        onNewEmployee={() => setForm({ kind: 'employee', primaryShopId: activeGroup.shop?.id })}
        onAddExisting={() => activeGroup.shop && setForm({ kind: 'addExisting', shop: activeGroup.shop })}
        onProfile={employee => setForm({ kind: 'person', employee })} {...personActions} />}
      {form?.kind === 'person' && <EmployeeProfile employee={form.employee} shops={allShops} canManage={canManage}
        onClose={() => setForm(null)} {...personActions} />}
      {canManage && form?.kind === 'employee' && <EmployeeForm shops={allShops} initialShopId={form.primaryShopId}
        onClose={() => setForm(null)} onSaved={saved} />}
      {canManage && form?.kind === 'shop' && <ShopForm onClose={() => setForm(null)} onSaved={saved} />}
      {canManage && form?.kind === 'shopAccess' && <ShopAccessForm employee={form.employee} shops={allShops}
        onClose={() => setForm(null)} onSaved={saved} />}
      {canManage && form?.kind === 'addExisting' && <ShopAccessForm shop={form.shop} employees={people}
        onClose={() => setForm(null)} onSaved={saved} />}
      {canManage && form?.kind === 'documents' && <DocumentsDialog employee={form.employee}
        onClose={() => setForm(null)} onSaved={() => saved('Документы сохранены')} />}
      {canManage && form?.kind === 'password' && <ChangePasswordDialog employeeId={form.employee.id} fullName={form.employee.fullName}
        onClose={() => setForm(null)} />}
    </section>
  );
}
