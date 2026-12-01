import { useState } from 'react';
import { ActionIcon, Alert, Button, Group, Skeleton, Tabs, Text, Title, UnstyledButton } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { addDays, format, isSameMonth, isSameYear, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, MapPin, Phone, Users } from 'lucide-react';
import { positionLabels, workforceQueryKeys } from '@/entities/workforce';
import { dateKey, loadWeek, monday, timeRange, type WeekShift } from '../model/week';
import { AttendanceActions } from './AttendanceActions';
import { ShopSchedule } from './ShopSchedule';
import css from './schedule.module.css';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });
const plurals = new Intl.PluralRules('ru-RU');
const shiftForms: Record<string, string> = { one: 'смена', few: 'смены', many: 'смен', other: 'смен' };

function weekTitle(first: Date) {
  const last = addDays(first, 6);
  const left = isSameMonth(first, last) ? 'd' : isSameYear(first, last) ? 'd MMM' : 'd MMM yyyy';
  return `${format(first, left, { locale: ru })} — ${format(last, 'd MMMM yyyy', { locale: ru })}`;
}

function ShiftRow({ shift }: { shift: WeekShift }) {
  const zone = new Intl.DateTimeFormat('ru-RU', {
    timeZone: shift.zone, timeZoneName: 'shortOffset',
  }).formatToParts(new Date(shift.startsAtUtc)).find(part => part.type === 'timeZoneName')?.value;
  return (
    <article className={css.shift}>
      <div>
        <div className={css.shiftTime}>{timeRange(shift.startsAtUtc, shift.endsAtUtc, shift.zone)}</div>
        <Text size="xs" c="dimmed">{zone} · {positionLabels[shift.role]}</Text>
      </div>
      <div>
        <Text fw={650}>{shift.coffeeShopName}</Text>
        <div className={css.address}><MapPin size={15} aria-hidden />{shift.coffeeShopAddress}</div>
        <AttendanceActions shift={shift} />
        {shift.notes && <p className={css.note}>{shift.notes}</p>}
        {shift.coworkers.length > 0 && (
          <details className={css.coworkers}>
            <summary><Users size={16} aria-hidden />Коллеги по смене ({shift.coworkers.length})<ChevronDown size={14} aria-hidden /></summary>
            <ul>
              {shift.coworkers.map(person => (
                <li key={person.employeeId + person.shiftStartsAtUtc}>
                  <Text size="sm" fw={600}>{person.fullName}</Text>
                  <Text size="sm">{positionLabels[person.position]} · {timeRange(person.shiftStartsAtUtc, person.shiftEndsAtUtc, shift.zone)}</Text>
                  {person.phone && <a href={'tel:' + person.phone.replace(/[^+\d]/g, '')}><Phone size={13} aria-hidden />{person.phone}</a>}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </article>
  );
}

function PersonalSchedule() {
  const [week, setWeek] = useState(() => monday(new Date()));
  const [selected, setSelected] = useState<string | null>(null);
  const first = dateKey(week);
  const today = dateKey(new Date());
  const days = Array.from({ length: 7 }, (_, index) => addDays(week, index));
  const query = useQuery({
    queryKey: [...workforceQueryKeys.schedule, 'personal', first],
    queryFn: ({ signal }) => loadWeek(week, signal),
  });
  const shifts = query.data ?? [];
  const totalHours = shifts.reduce((sum, shift) => sum + (Date.parse(shift.endsAtUtc) - Date.parse(shift.startsAtUtc)) / 3_600_000, 0);
  const matchesDay = (shift: WeekShift, day: string) => shift.firstDay <= day && shift.lastDay >= day;
  const groups = days.map(day => {
    const key = dateKey(day);
    const rows = selected
      ? shifts.filter(shift => key === selected && matchesDay(shift, selected))
      : shifts.filter(shift => key === (shift.firstDay < first ? first : shift.firstDay));
    return { key, rows };
  }).filter(group => group.rows.length);
  function navigate(date: Date) {
    setSelected(null);
    setWeek(monday(date));
  }

  return (
    <section className={css.page}>
      <div className={css.toolbar}>
        <h2>{weekTitle(week)}</h2>
        <Group gap={4} wrap="nowrap">
          <ActionIcon size="lg" variant="subtle" aria-label="Предыдущая неделя" onClick={() => navigate(addDays(week, -7))}><ChevronLeft size={19} /></ActionIcon>
          <Button size="xs" variant="default" onClick={() => navigate(new Date())}>Сегодня</Button>
          <ActionIcon size="lg" variant="subtle" aria-label="Следующая неделя" onClick={() => navigate(addDays(week, 7))}><ChevronRight size={19} /></ActionIcon>
        </Group>
      </div>
      <div className={css.week} aria-label="Выбор дня недели">
        {days.map(day => {
          const key = dateKey(day);
          const count = shifts.filter(shift => matchesDay(shift, key)).length;
          const label = format(day, 'EEEE, d MMMM', { locale: ru });
          return (
            <UnstyledButton key={key} className={css.day} data-current={key === today || undefined}
              data-selected={selected === key || undefined} aria-label={label + (count ? ', ' + count + ' ' + shiftForms[plurals.select(count)] : '')}
              aria-current={key === today ? 'date' : undefined} aria-pressed={key === selected}
              onClick={() => setSelected(selected === key ? null : key)}>
              <span>{format(day, 'EEEEEE', { locale: ru })}</span>
              <strong>{format(day, 'd')}</strong>
              <i className={css.mark} data-shift={count > 0 || undefined} />
            </UnstyledButton>
          );
        })}
      </div>
      {query.isLoading && <Skeleton height={110} role="status" aria-label="Загрузка расписания" />}
      {query.isError && <Alert color="red" title="Не удалось загрузить расписание" role="alert">
        <Text size="sm">{query.error.message}</Text>
        <Button mt="sm" size="xs" variant="default" onClick={() => query.refetch()}>Повторить</Button>
      </Alert>}
      {query.data && <>
        <div className={css.summary}>
          <span>{shifts.length} {shiftForms[plurals.select(shifts.length)]} за неделю</span>
          <span>{number.format(totalHours)} ч по плану</span>
          {selected && <Button size="compact-sm" variant="subtle" onClick={() => setSelected(null)}>Вся неделя</Button>}
        </div>
        {groups.map(({ key, rows }) => (
          <section className={css.dayGroup} key={key}>
            <h3>{format(parseISO(key), 'EEEE, d MMMM', { locale: ru })}</h3>
            {rows.map(shift => <ShiftRow key={shift.shiftId} shift={shift} />)}
          </section>
        ))}
        {!groups.length && <div className={css.empty}>
          <CalendarDays size={28} strokeWidth={1.4} aria-hidden />
          <Text fw={600}>{selected ? 'В этот день смен нет' : 'На этой неделе смен нет'}</Text>
          <Text size="sm" c="dimmed">Здесь появятся ваши опубликованные смены.</Text>
        </div>}
      </>}
    </section>
  );
}

export function MySchedulePage({ canPlan }: { canPlan: boolean }) {
  return <section className={css.page}>
    <Title order={1}>{canPlan ? 'Мои смены' : 'Расписание'}</Title>
    {canPlan ? <PersonalSchedule /> : <Tabs defaultValue="personal" keepMounted={false}>
      <Tabs.List aria-label="Вид расписания">
        <Tabs.Tab value="personal">Мои смены</Tabs.Tab>
        <Tabs.Tab value="shop">График кофейни</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value="personal"><PersonalSchedule /></Tabs.Panel>
      <Tabs.Panel value="shop"><ShopSchedule /></Tabs.Panel>
    </Tabs>}
  </section>;
}
