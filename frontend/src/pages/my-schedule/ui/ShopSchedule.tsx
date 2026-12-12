import { useLayoutEffect, useRef, useState } from 'react';
import { ActionIcon, Alert, Button, Select, Skeleton, Text, UnstyledButton } from '@mantine/core';
import { useMediaQuery } from '@mantine/hooks';
import { useQuery } from '@tanstack/react-query';
import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { ArrowLeftRight, Store, X } from 'lucide-react';
import { useSession } from '@/entities/session';
import type { SwapShift } from '@/entities/shift-swap';
import { positionLabels, workforceQueryKeys, type CoffeeShop, type Position } from '@/entities/workforce';
import { api } from '@/shared/api';
import { calendarWeek, localMidnight, moveDate, shopToday, weekLabel } from '@/shared/lib/calendar-week';
import { compactLayoutQuery } from '@/shared/lib/layout';
import { shiftTimeRange } from '@/shared/lib/shift-time-range';
import { readableTimeZone } from '@/shared/lib/time-zone';
import { EmployeeAvatar, PeriodNavigation, WeekStrip } from '@/shared/ui';
import { timeRange, type WeekShift } from '../model/week';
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

interface SwapChoice {
  offered?: WeekShift;
  onCancelSwap?: () => void;
}

function PublishedWeek({ shop, employeeId, canSwap, offered, choosing }: {
  shop: ScheduleShop; employeeId: string; canSwap: boolean; offered?: WeekShift; choosing: boolean;
}) {
  const compact = useMediaQuery(compactLayoutQuery, true);
  const zone = readableTimeZone(shop.timeZoneId);
  const today = shopToday(zone);
  const [anchor, setAnchor] = useState<string | null>(offered?.firstDay ?? null);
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
  const now = new Date().getTime();
  const canOffer = (shift: PublishedShift) => canSwap && shift.assignedEmployeeId !== employeeId &&
    shift.assignedEmployeePosition === 'Barista' && Date.parse(shift.startsAtUtc) > now;
  const choices = choosing ? shifts.data?.filter(canOffer) ?? [] : [];

  function entry(shift: PublishedShift) {
    const mine = shift.assignedEmployeeId === employeeId;
    return <li key={shift.id} data-mine={mine || undefined}>
      <div className={css.assignee}>
        <EmployeeAvatar name={shift.assignedEmployeeName} photo={shift.assignedEmployeeAvatar} size={compact ? 28 : 22} />
        <strong>{shift.assignedEmployeeName}{mine && <small> · Вы</small>}</strong>
      </div>
      <span>{choosing ? shiftTimeRange({ ...shift, timeZoneId: zone }) : timeRange(shift.startsAtUtc, shift.endsAtUtc, zone)}</span>
      {compact && !choosing && <span>{positionLabels[shift.requiredPosition]}</span>}
      {canOffer(shift) &&
        <UnstyledButton className={css.swapAction} aria-label={`Предложить обмен (${shift.assignedEmployeeName})`}
          onClick={() => setTarget({
            id: shift.id, coffeeShopId: shop.id, coffeeShopName: shop.name, timeZoneId: shop.timeZoneId,
            employeeId: shift.assignedEmployeeId, employeeName: shift.assignedEmployeeName,
            startsAtUtc: shift.startsAtUtc, endsAtUtc: shift.endsAtUtc,
          })}><ArrowLeftRight size={15} aria-hidden />{compact || choosing ? 'Предложить обмен' : 'Обмен'}</UnstyledButton>}
    </li>;
  }

  return <>
    <div className={css.calendar}>
      <div className={css.toolbar}>
        <h2>{weekLabel(days)}</h2>
        <PeriodNavigation onPrevious={() => setAnchor(moveDate(selected, -7))} onToday={() => setAnchor(null)}
          onNext={() => setAnchor(moveDate(selected, 7))} />
      </div>
      {compact && !choosing && <WeekStrip days={days} today={today} selected={selected}
        counts={columns.map(column => column.rows.length)} onSelect={setAnchor} />}
    </div>
    {shifts.isPending && <Skeleton height={100} aria-label="Загрузка графика" />}
    {shifts.isError && <Failure error={shifts.error} retry={() => shifts.refetch()} />}
    {shifts.isSuccess && (choosing ? <section className={css.dayGroup} aria-label="Смены коллег для обмена">
      {offered && <h3>Выберите смену коллеги</h3>}
      {choices.length > 0 ? <ul className={css.people + ' ' + css.choices}>{choices.map(entry)}</ul>
        : <Text c="dimmed" my="md">На этой неделе нет будущих смен других бариста. Попробуйте выбрать другую неделю или кофейню.</Text>}
    </section> : compact ? <section className={css.dayGroup}>
      <h3><time dateTime={current.day}>{format(current.date, 'EEEE, d MMMM', { locale: ru })}</time></h3>
      {current.rows.length ? <ul className={css.people}>{current.rows.map(entry)}</ul>
        : <Text c="dimmed" my="md">В этот день опубликованных смен нет.</Text>}
    </section> : shifts.data.length ? <table className={css.teamWeek} aria-label="График кофейни по должностям">
      <thead><tr><th scope="col">Должность</th>{columns.map(({ day, date }) =>
        <th scope="col" key={day} aria-current={day === today ? 'date' : undefined}>{format(date, 'EEEEEE, d', { locale: ru })}</th>)}</tr></thead>
      <tbody>{(Object.keys(positionLabels) as Position[]).filter(role => shifts.data.some(s => s.requiredPosition === role))
        .map(role => <tr key={role}><th scope="row">{positionLabels[role]}</th>
          {columns.map(({ day, rows }) => <td key={day}>
            <ul className={css.people}>{rows.filter(s => s.requiredPosition === role).map(entry)}</ul>
          </td>)}</tr>)}</tbody>
    </table> : <Text c="dimmed">На этой неделе опубликованных смен нет.</Text>)}
    {target && <OfferSwapDialog target={target} employeeId={employeeId} offeredId={offered?.shiftId} onClose={() => setTarget(null)} />}
  </>;
}

export function ShopSchedule({ offered, onCancelSwap }: SwapChoice) {
  const session = useSession();
  const employeeId = session?.employeeId ?? '';
  const choosing = !!onCancelSwap;
  const [shopId, setShopId] = useState<string | null>(offered?.coffeeShopId ?? null);
  const intro = useRef<HTMLDivElement>(null);
  const shops = useQuery({
    queryKey: [...workforceQueryKeys.employees, employeeId, 'shops'],
    queryFn: ({ signal }) => api<ScheduleShop[]>('/schedule/my/shops', { signal }),
  });
  useLayoutEffect(() => {
    if (choosing && shops.isSuccess) intro.current?.scrollIntoView?.({ block: 'nearest' });
  }, [shops.isSuccess, choosing]);
  if (shops.isPending) return <Skeleton mt="md" height={60} aria-label="Загрузка кофеен" />;
  if (shops.isError) return <Failure error={shops.error} retry={() => shops.refetch()} />;
  const shop = shops.data.find(s => s.id === shopId) ?? shops.data[0];
  if (!shop) return <Text my="lg">Вы пока не закреплены ни за одной кофейней.</Text>;
  return <div className={css.team}>
    {onCancelSwap && <div className={css.swapIntro} ref={intro}>
      <ArrowLeftRight size={19} aria-hidden />
      <div>
        <Text fw={700} size="sm">{offered ? 'Ваша смена для обмена' : 'Новый обмен'}</Text>
        <Text size="sm">{offered ? `${offered.coffeeShopName} · ${shiftTimeRange(offered)}`
          : 'Выберите смену коллеги, затем свою.'}</Text>
      </div>
      <ActionIcon size={42} variant="subtle" aria-label="Отменить выбор смены" onClick={onCancelSwap}><X size={18} /></ActionIcon>
    </div>}
    {shops.data.length > 1 ? <Select aria-label="Кофейня" leftSection={<Store size={17} />} allowDeselect={false} value={shop.id}
      data={shops.data.map(s => ({ value: s.id, label: s.name }))} onChange={setShopId} />
      : <Text fw={650}>{shop.name}</Text>}
    <PublishedWeek shop={shop} employeeId={employeeId} canSwap={session?.position === 'Barista'}
      offered={offered} choosing={choosing} />
  </div>;
}
