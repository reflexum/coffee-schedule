import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Alert, Button, Skeleton, Tabs, Text, Title } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { addDays, format, isSameMonth, isSameYear, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { CalendarCheck, ChevronDown, Clock3, MapPin, Phone, Users } from 'lucide-react';
import { PeriodNavigation, WeekStrip } from '@/shared/ui';
import { shiftCount } from '@/shared/lib/shift-count';
import { useSession } from '@/entities/session';
import { positionLabels, workforceQueryKeys } from '@/entities/workforce';
import { dateKey, loadWeek, monday, timeRange, type WeekShift } from '../model/week';
import { ShiftActions } from './ShiftActions';
import { ShopSchedule } from './ShopSchedule';
import css from './schedule.module.css';

const number = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 2 });

function weekTitle(first: Date) {
  const last = addDays(first, 6);
  const left = isSameMonth(first, last) ? 'd' : isSameYear(first, last) ? 'd MMM' : 'd MMM yyyy';
  return `${format(first, left, { locale: ru })} — ${format(last, 'd MMMM yyyy', { locale: ru })}`;
}

type OfferShift = (shift: WeekShift) => void;

function ShiftRow({ shift, onOffer }: { shift: WeekShift; onOffer?: OfferShift }) {
  const zone = new Intl.DateTimeFormat('ru-RU', {
    timeZone: shift.zone, timeZoneName: 'shortOffset',
  }).formatToParts(new Date(shift.startsAtUtc)).find(part => part.type === 'timeZoneName')?.value;
  return (
    <article className={css.shift}>
      <div>
        <div className={css.shiftTime}>{timeRange(shift.startsAtUtc, shift.endsAtUtc, shift.zone)}</div>
        <Text size="xs" c="dimmed">{zone} · {positionLabels[shift.role]}</Text>
      </div>
      <div className={css.details}>
        <div>
          <Text fw={700}>{shift.coffeeShopName}</Text>
          <div className={css.address}><MapPin size={15} aria-hidden />{shift.coffeeShopAddress}</div>
        </div>
        <ShiftActions shift={shift} onOffer={onOffer} />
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

function PersonalSchedule({ onOffer }: { onOffer?: OfferShift }) {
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
    <section>
      <div className={css.calendar}>
        <div className={css.toolbar}>
          <h2>{weekTitle(week)}</h2>
          <PeriodNavigation onPrevious={() => navigate(addDays(week, -7))} onToday={() => navigate(new Date())}
            onNext={() => navigate(addDays(week, 7))} />
        </div>
        <WeekStrip days={days.map(dateKey)} today={today} selected={selected}
          counts={days.map(day => shifts.filter(shift => matchesDay(shift, dateKey(day))).length)}
          onSelect={key => setSelected(selected === key ? null : key)} />
        {query.data && <div className={css.summary}>
          <span><CalendarCheck size={17} />{shiftCount(shifts.length)} за неделю</span>
          <span><Clock3 size={16} />{number.format(totalHours)} ч по плану</span>
          {selected && <Button size="compact-sm" variant="subtle" onClick={() => setSelected(null)}>Вся неделя</Button>}
        </div>}
      </div>
      {query.isLoading && <Skeleton height={110} role="status" aria-label="Загрузка расписания" />}
      {query.isError && <Alert color="red" title="Не удалось загрузить расписание" role="alert">
        <Text size="sm">{query.error.message}</Text>
        <Button mt="sm" size="xs" variant="default" onClick={() => query.refetch()}>Повторить</Button>
      </Alert>}
      {query.data && <>
        {groups.map(({ key, rows }) => (
          <section className={css.dayGroup} key={key}>
            <h3><time dateTime={key}>{format(parseISO(key), 'EEEE, d MMMM', { locale: ru })}</time>
              {key === today && <span>Сегодня</span>}
            </h3>
            {rows.map(shift => <ShiftRow key={shift.shiftId} shift={shift} onOffer={onOffer} />)}
          </section>
        ))}
        {!groups.length && <div className={css.empty}>
          <img src="/coffee-mascot.webp" width="104" height="95" alt="" />
          <Text fw={600}>{selected ? 'В этот день смен нет' : 'На этой неделе смен нет'}</Text>
          <Text size="sm" c="dimmed">Здесь появятся ваши опубликованные смены.</Text>
        </div>}
      </>}
    </section>
  );
}

function ScheduleTabs({ onOffer, offered, onCancelSwap }: {
  onOffer?: OfferShift;
  offered?: WeekShift;
  onCancelSwap?: () => void;
}) {
  const [tab, setTab] = useState('personal');
  return <Tabs value={onCancelSwap ? 'shop' : tab} keepMounted={false} keepMountedMode="display-none"
    onChange={value => {
      if (value) setTab(value);
      if (value === 'personal') onCancelSwap?.();
    }}>
    <Tabs.List aria-label="Вид расписания">
      <Tabs.Tab value="personal">Мои смены</Tabs.Tab>
      <Tabs.Tab value="shop">График кофейни</Tabs.Tab>
    </Tabs.List>
    <Tabs.Panel value="personal" keepMounted><PersonalSchedule onOffer={onOffer} /></Tabs.Panel>
    <Tabs.Panel value="shop">
      <ShopSchedule offered={offered} onCancelSwap={onCancelSwap} />
    </Tabs.Panel>
  </Tabs>;
}

function BaristaSchedule() {
  const [params, setParams] = useSearchParams();
  const [offered, setOffered] = useState<WeekShift>();
  const choosing = params.get('view') === 'shop';
  return <ScheduleTabs offered={choosing ? offered : undefined}
    onOffer={shift => {
      setOffered(shift);
      setParams({ view: 'shop' });
    }}
    onCancelSwap={choosing ? () => {
      setOffered(undefined);
      setParams({}, { replace: true });
    } : undefined} />;
}

export function MySchedulePage({ canPlan }: { canPlan: boolean }) {
  const session = useSession();
  return <section className={css.page}>
    <Title order={1}>{canPlan ? 'Мои смены' : 'Расписание'}</Title>
    {canPlan ? <PersonalSchedule /> : session?.position === 'Barista' ? <BaristaSchedule /> : <ScheduleTabs />}
  </section>;
}
