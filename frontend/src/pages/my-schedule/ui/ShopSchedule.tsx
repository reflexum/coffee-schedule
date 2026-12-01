import { useState } from 'react';
import { ActionIcon, Alert, Button, Group, Select, Skeleton, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { ArrowLeftRight, ChevronLeft, ChevronRight } from 'lucide-react';
import { useSession } from '@/entities/session';
import type { SwapShift } from '@/entities/shift-swap';
import { positionLabels, workforceQueryKeys, type CoffeeShop, type Position } from '@/entities/workforce';
import { api } from '@/shared/api';
import { calendarWeek, localMidnight, moveDate, shopToday, weekLabel } from '@/shared/lib/calendar-week';
import { compactLayoutQuery } from '@/shared/lib/layout';
import { readableTimeZone } from '@/shared/lib/time-zone';
import { EmployeeAvatar } from '@/shared/ui';
import { timeRange } from '../model/week';
import { OfferSwapDialog } from './OfferSwapDialog';
import css from './schedule.module.css';

type ScheduleShop = Pick<CoffeeShop, 'id' | 'name' | 'timeZoneId'>;
interface PublishedShift {
  id: string;
  startsAtUtc: string;
  endsAtUtc: string;
  assignedEmployeeId: string;
  assignedEmployeeName: string;
  assignedEmployeeAvatar: string | null;
  assignedEmployeePosition: Position;
  requiredPosition: Position;
}

function Failure({ error, retry }: { error: Error; retry: () => void }) {
  return <Alert color="red" role="alert" title="Не удалось загрузить график">
    <Text size="sm">{error.message}</Text>
    <Button size="xs" variant="default" mt="xs" onClick={retry}>Повторить</Button>
  </Alert>;
}

function PublishedWeek({ shop, employeeId, canSwap }: { shop: ScheduleShop; employeeId: string; canSwap: boolean }) {
  const compact = useMediaQuery(compactLayoutQuery, true);
  const zone = readableTimeZone(shop.timeZoneId);
  const today = shopToday(zone);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [target, setTarget] = useState<SwapShift | null>(null);
  const selected = anchor ?? today;
  const days = calendarWeek(selected);
  const from = localMidnight(days[0], zone);
  const to = localMidnight(moveDate(days[6], 1), zone);
  const shifts = useQuery({
    queryKey: [...workforceQueryKeys.schedule, 'published-shop-week', employeeId, shop.id, from, to],
    queryFn: ({ signal }) => api<PublishedShift[]>(
      `/shops/${shop.id}/shifts?${new URLSearchParams({ from, to, status: 'Published', compact: 'true' })}`, { signal }),
  });
  const columns = days.map(day => {
    const start = Date.parse(localMidnight(day, zone));
    const end = Date.parse(localMidnight(moveDate(day, 1), zone));
    return {
      day, date: parseISO(day),
      rows: (shifts.data ?? []).filter(s => Date.parse(s.startsAtUtc) < end && start < Date.parse(s.endsAtUtc)),
    };
  });
  const current = columns.find(c => c.day === selected)!;

  function entry(shift: PublishedShift) {
    const mine = shift.assignedEmployeeId === employeeId;
    return <li key={shift.id} data-mine={mine || undefined}>
      <div className={css.assignee}>
        <EmployeeAvatar name={shift.assignedEmployeeName} photo={shift.assignedEmployeeAvatar} size={compact ? 28 : 22} />
        <strong>{shift.assignedEmployeeName}{mine && <small> · Вы</small>}</strong>
      </div>
      <span>{timeRange(shift.startsAtUtc, shift.endsAtUtc, zone)}</span>
      {compact && <span>{positionLabels[shift.requiredPosition]}</span>}
      {canSwap && !mine && shift.assignedEmployeePosition === 'Barista' && Date.parse(shift.startsAtUtc) > new Date().getTime() &&
        <UnstyledButton className={css.swapAction} aria-label={`Предложить обмен (${shift.assignedEmployeeName})`}
          onClick={() => setTarget({
            id: shift.id, coffeeShopId: shop.id, coffeeShopName: shop.name, timeZoneId: shop.timeZoneId,
            employeeId: shift.assignedEmployeeId, employeeName: shift.assignedEmployeeName,
            startsAtUtc: shift.startsAtUtc, endsAtUtc: shift.endsAtUtc,
          })}><ArrowLeftRight size={14} aria-hidden />Обмен</UnstyledButton>}
    </li>;
  }

  return <>
    <div className={css.toolbar}>
      <h2>{weekLabel(days)}</h2>
      <Group gap={4} wrap="nowrap">
        <ActionIcon size="lg" variant="subtle" aria-label="Предыдущая неделя" onClick={() => setAnchor(moveDate(selected, -7))}><ChevronLeft size={19} /></ActionIcon>
        <Button size="xs" variant="default" onClick={() => setAnchor(null)}>Сегодня</Button>
        <ActionIcon size="lg" variant="subtle" aria-label="Следующая неделя" onClick={() => setAnchor(moveDate(selected, 7))}><ChevronRight size={19} /></ActionIcon>
      </Group>
    </div>
    {compact && <div className={css.week} aria-label="Дни недели">
      {columns.map(({ day, date, rows }) => <UnstyledButton type="button" className={css.day} key={day}
        aria-pressed={day === selected} aria-label={format(date, 'EEEE, d MMMM', { locale: ru })}
        data-selected={day === selected || undefined} data-current={day === today || undefined}
        onClick={() => setAnchor(day)}>
        <span>{format(date, 'EEEEEE', { locale: ru })}</span><strong>{date.getDate()}</strong>
        <i className={css.mark} data-shift={rows.length > 0 || undefined} />
      </UnstyledButton>)}
    </div>}
    {shifts.isPending && <Skeleton height={100} aria-label="Загрузка графика" />}
    {shifts.isError && <Failure error={shifts.error} retry={() => shifts.refetch()} />}
    {shifts.isSuccess && (compact ? <section className={css.dayGroup}>
      <h3>{format(current.date, 'EEEE, d MMMM', { locale: ru })}</h3>
      {current.rows.length ? <ul className={css.people}>{current.rows.map(entry)}</ul>
        : <Text c="dimmed" my="md">В этот день опубликованных смен нет.</Text>}
    </section> : shifts.data.length ? <table className={css.teamWeek} aria-label="График кофейни по должностям">
      <thead><tr><th scope="col">Должность</th>{columns.map(({ day, date }) =>
        <th scope="col" key={day}>{format(date, 'EEEEEE, d', { locale: ru })}</th>)}</tr></thead>
      <tbody>{(Object.keys(positionLabels) as Position[]).filter(role => shifts.data.some(s => s.requiredPosition === role))
        .map(role => <tr key={role}><th scope="row">{positionLabels[role]}</th>
          {columns.map(({ day, rows }) => <td key={day}>
            <ul className={css.people}>{rows.filter(s => s.requiredPosition === role).map(entry)}</ul>
          </td>)}</tr>)}</tbody>
    </table> : <Text c="dimmed">На этой неделе опубликованных смен нет.</Text>)}
    {target && <OfferSwapDialog target={target} employeeId={employeeId} onClose={() => setTarget(null)} />}
  </>;
}

export function ShopSchedule() {
  const session = useSession();
  const employeeId = session?.employeeId ?? '';
  const [shopId, setShopId] = useState<string | null>(null);
  const shops = useQuery({
    queryKey: [...workforceQueryKeys.employees, employeeId, 'shops'],
    queryFn: ({ signal }) => api<ScheduleShop[]>('/schedule/my/shops', { signal }),
  });
  if (shops.isPending) return <Skeleton mt="md" height={60} aria-label="Загрузка кофеен" />;
  if (shops.isError) return <Failure error={shops.error} retry={() => shops.refetch()} />;
  const shop = shops.data.find(s => s.id === shopId) ?? shops.data[0];
  if (!shop) return <Text my="lg">Вы пока не закреплены ни за одной кофейней.</Text>;
  return <div className={css.team}>
    {shops.data.length > 1 ? <Select label="Кофейня" allowDeselect={false} value={shop.id}
      data={shops.data.map(s => ({ value: s.id, label: s.name }))} onChange={setShopId} />
      : <Text fw={650}>{shop.name}</Text>}
    <PublishedWeek shop={shop} employeeId={employeeId} canSwap={session?.position === 'Barista'} />
  </div>;
}
