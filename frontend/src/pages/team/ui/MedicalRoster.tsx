import { useState } from 'react';
import { Button, Stack, Text, TextInput } from '@mantine/core';
import { CalendarHeart, Pencil, Search } from 'lucide-react';
import { MedicalSummary } from '@/entities/session';
import { positionLabels, type CoffeeShop, type Employee } from '@/entities/workforce';
import { EmployeeAvatar } from '@/shared/ui';
import { findEmployee } from '../model/roster';
import styles from './team.module.css';

const filters = [
  { value: 'all', label: 'Все', empty: 'Пока нет сотрудников' },
  { value: 'Expired', label: 'Просрочены', empty: 'Просроченных медкнижек нет' },
  { value: 'Expiring', label: 'Истекают', empty: 'В ближайшие 14 дней медкнижки не истекают' },
  { value: 'Unknown', label: 'Без даты', empty: 'Все даты указаны' },
] as const;
type Filter = typeof filters[number]['value'];

interface Props {
  people: Employee[];
  shops: CoffeeShop[];
  onEdit: (person: Employee) => void;
}

export function MedicalRoster({ people, shops, onEdit }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const shopNames = new Map(shops.map(shop => [shop.id, shop.name]));
  const query = search.trim().toLocaleLowerCase('ru');
  const found = people.filter(person => findEmployee(person, query) ||
    person.accessibleCoffeeShopIds.some(id => shopNames.get(id)?.toLocaleLowerCase('ru').includes(query)));
  const matches = (person: Employee, value: Filter) => value === 'all' ||
    (person.medical?.medicalReminder ?? person.medical?.medicalStatus) === value;
  const visible = found.filter(person => matches(person, filter)).sort((a, b) =>
    (a.medical?.daysLeft ?? Infinity) - (b.medical?.daysLeft ?? Infinity) ||
    a.fullName.localeCompare(b.fullName, 'ru'));

  return <Stack gap="md">
    <div className={styles.medicalToolbar}>
      <TextInput type="search" aria-label="Поиск по медкнижкам" placeholder="Сотрудник или кофейня"
        className={styles.search} leftSection={<Search size={17} />} value={search}
        onChange={event => setSearch(event.currentTarget.value)} />
      <div role="group" aria-label="Срок медосмотра" className={styles.filters}>
        {filters.map(({ value, label }) => <button key={value} type="button" aria-pressed={filter === value}
          onClick={() => setFilter(value)}>
          {label} <span>{found.filter(person => matches(person, value)).length}</span>
        </button>)}
      </div>
    </div>
    <Text c="dimmed" size="sm">В списке только активные сотрудники. Отмечаем медкнижки за 14 дней до окончания срока.</Text>
    {visible.length > 0 ? <ul className={styles.shops} aria-label="Медкнижки сотрудников">
      {visible.map(person => <li key={person.id}>
        <button type="button" className={styles.medicalRow} aria-haspopup="dialog" onClick={() => onEdit(person)}>
          <EmployeeAvatar name={person.fullName} photo={person.avatar} size={38} />
          <span className={styles.personInfo}>
            <strong>{person.fullName}</strong>
            <span>{positionLabels[person.position]} · {shopNames.get(person.primaryCoffeeShopId ?? '') || 'Нет основной кофейни'}</span>
          </span>
          {person.medical && <MedicalSummary medical={person.medical} compact />}
          <Pencil size={17} className={styles.chevron} aria-label="Изменить документы" />
        </button>
      </li>)}
    </ul> : <Stack role="status" align="center" gap="sm" className={styles.empty}>
      <CalendarHeart size={27} strokeWidth={1.5} />
      <strong>{query ? 'Совпадений не найдено' : filters.find(item => item.value === filter)?.empty}</strong>
      {(query || filter !== 'all') &&
        <Button size="sm" variant="subtle" onClick={() => { setSearch(''); setFilter('all'); }}>Показать всех</Button>}
    </Stack>}
  </Stack>;
}
