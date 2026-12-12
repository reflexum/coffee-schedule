import { ActionIcon, Alert, Button, Drawer, Group, Menu, Stack, Text, TextInput } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { ChevronDown, ChevronRight, Clock3, FileText, KeyRound, MapPin, MoreHorizontal, Search, UserRoundPlus, UsersRound } from 'lucide-react';
import { MedicalSummary } from '@/entities/session';
import { positionLabels, type CoffeeShop, type Employee } from '@/entities/workforce';
import { compactLayoutQuery } from '@/shared/lib/layout';
import { EmployeeAvatar } from '@/shared/ui';
import { type RosterGroup, employeeCount, findEmployee } from '../model/roster';
import styles from './team.module.css';

interface RosterProps {
  group: RosterGroup;
  shops: CoffeeShop[];
  canManage: boolean;
  canAssign: boolean;
  search: string;
  message: string;
  onClose: () => void;
  onSearch: (value: string) => void;
  onNewEmployee: () => void;
  onAddExisting: () => void;
  onProfile: (employee: Employee) => void;
  onGrant: (employee: Employee) => void;
  onDocuments: (employee: Employee) => void;
  onPassword: (employee: Employee) => void;
}

export function ShopRoster({ group, shops, canManage, canAssign, search, message, onClose, onSearch,
  onNewEmployee, onAddExisting, onProfile, onGrant, onDocuments, onPassword }: RosterProps) {
  const mobile = useMediaQuery(compactLayoutQuery);
  const matches = group.people.filter(person => findEmployee(person, search.trim().toLocaleLowerCase('ru')));
  const shop = group.shop;
  return <Drawer opened onClose={onClose} title={group.name}
    position={mobile ? 'bottom' : 'right'} size={mobile ? '88dvh' : 520}
    classNames={{ content: mobile ? styles.bottomSheet : styles.drawer, header: styles.drawerHeader, title: styles.drawerTitle, body: styles.drawerBody }}
    closeButtonProps={{ 'aria-label': 'Закрыть команду', size: mobile ? 'xl' : 'md' }}>
    <Stack gap="lg">
      {shop && <div className={styles.shopMeta}>
        <span><MapPin size={15} />{shop.address}</span>
        <span><Clock3 size={15} />{shop.openingTime.slice(0, 5)}–{shop.closingTime.slice(0, 5)} · {shop.timeZoneId}</span>
      </div>}
      <div className={styles.rosterHeader}>
        <strong>{employeeCount(group.people.length)}</strong>
        {canManage && (!shop || shop.isActive) && <Menu position="bottom-end">
          <Menu.Target><Button size="xs" variant="light" rightSection={<ChevronDown size={13} />}>Добавить</Button></Menu.Target>
          <Menu.Dropdown>
            {canAssign && <Menu.Item leftSection={<UsersRound size={15} />} onClick={onAddExisting}>Закрепить сотрудника</Menu.Item>}
            <Menu.Item leftSection={<UserRoundPlus size={15} />} onClick={onNewEmployee}>Новый сотрудник</Menu.Item>
          </Menu.Dropdown>
        </Menu>}
      </div>
      {message && <Alert role="status" color="forest">{message}</Alert>}
      {group.people.length > 0 && <TextInput type="search" aria-label="Найти сотрудника" placeholder="Имя или должность"
        leftSection={<Search size={16} />} value={search} onChange={event => onSearch(event.currentTarget.value)} />}
      {matches.length > 0 ? <ul className={styles.roster}>
        {matches.map(person => {
          const primary = shops.find(s => s.id === person.primaryCoffeeShopId);
          const accessLabel = shop && person.primaryCoffeeShopId !== shop.id
            ? primary ? 'Основная кофейня — ' + primary.name : 'Дополнительное закрепление'
            : undefined;
          const canGrant = shops.some(s => s.isActive && !person.accessibleCoffeeShopIds.includes(s.id));
          return <li key={person.id} className={styles.person}>
            <button type="button" className={styles.personProfile} aria-label={'Профиль · ' + person.fullName}
              aria-haspopup="dialog" onClick={() => onProfile(person)}>
              <EmployeeAvatar name={person.fullName} photo={person.avatar} size={38} />
              <span className={styles.personInfo}>
                <strong>{person.fullName} <ChevronRight size={14} /></strong>
                <span>{positionLabels[person.position]}{!person.isActive && ' · Неактивен'}</span>
                {accessLabel && <span>{accessLabel}</span>}
              </span>
            </button>
            {canManage && <Menu position="bottom-end">
              <Menu.Target><ActionIcon variant="subtle" color="gray" size={mobile ? 'xl' : 'md'} aria-label={'Действия с сотрудником ' + person.fullName}>
                <MoreHorizontal size={18} />
              </ActionIcon></Menu.Target>
              <Menu.Dropdown>
                <Menu.Item leftSection={<FileText size={15} />} onClick={() => onDocuments(person)}>Документы</Menu.Item>
                {canGrant && <Menu.Item leftSection={<MapPin size={15} />} onClick={() => onGrant(person)}>Закрепить за кофейней</Menu.Item>}
                <Menu.Item leftSection={<KeyRound size={15} />} onClick={() => onPassword(person)}>Задать пароль</Menu.Item>
              </Menu.Dropdown>
            </Menu>}
            <div className={styles.contact}><a href={'tel:' + person.phone}>{person.phone}</a><a href={'mailto:' + person.email}>{person.email}</a></div>
            {canManage && person.medical && <button type="button" className={styles.documentLink}
              aria-haspopup="dialog" onClick={() => onDocuments(person)}>
              Медкнижка <MedicalSummary medical={person.medical} compact />
            </button>}
          </li>;
        })}
      </ul> : <Group justify="space-between">
        <Text size="sm" c="dimmed">{search ? 'Совпадений не найдено' : 'Здесь пока нет сотрудников'}</Text>
        {search && <Button variant="subtle" size="xs" onClick={() => onSearch('')}>Сбросить поиск</Button>}
      </Group>}
    </Stack>
  </Drawer>;
}
