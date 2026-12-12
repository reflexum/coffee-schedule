import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Group, Modal, Select, Skeleton, Stack, Text } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useMediaQuery } from '@mantine/hooks';
import { CalendarDays, Clock3, MapPin, MessageSquareText, Plus, Send, Store } from 'lucide-react';
import { PeriodNavigation } from '@/shared/ui';
import { api } from '@/shared/api';
import { readableTimeZone } from '@/shared/lib/time-zone';
import { workforceQueryKeys, type CoffeeShop } from '@/entities/workforce';
import { useSession } from '@/entities/session';
import { swapQueryKey } from '@/entities/shift-swap';
import type { ShiftPreference } from '@/entities/preference';
import { ShiftEditor, type Shift } from '@/features/shift-editor';
import { calendarWeek, localMidnight, moveDate, shopToday, weekLabel } from '@/shared/lib/calendar-week';
import type { PlanningSlot } from '../model/planning';
import { WeekPlanner } from './WeekPlanner';
import styles from './manager.module.css';

function QueryFailure({ title, error, retry }: { title: string; error: Error; retry: () => void }) {
  return <Alert color="red" role="alert" title={title}>{error.message}<div><Button size="compact-sm" variant="subtle" onClick={retry}>Повторить</Button></div></Alert>;
}

export function ManagerPage() {
  const session = useSession();
  const compact = useMediaQuery('(max-width: 66em), not (pointer: fine)', true);
  const client = useQueryClient();
  const [shopId, setShopId] = useState<string | null>(null);
  const [anchor, setAnchor] = useState<string | null>(null);
  const [editor, setEditor] = useState<PlanningSlot | null>(null);
  const [confirmation, setConfirmation] = useState(false);
  const [notice, setNotice] = useState<{ message: string; warnings?: string[] | null } | null>(null);
  const shops = useQuery({ queryKey: ['shops'], queryFn: ({ signal }) => api<CoffeeShop[]>('/shops', { signal }) });
  const shop = shops.data?.find(s => s.id === shopId) ?? shops.data?.find(s => s.isActive) ?? shops.data?.[0];
  const zone = readableTimeZone(shop?.timeZoneId ?? 'UTC');
  const today = shopToday(zone);
  const selectedDay = anchor ?? today;
  const days = calendarWeek(selectedDay);
  const from = localMidnight(days[0], zone);
  const to = localMidnight(moveDate(days[6], 1), zone);
  const shifts = useQuery({
    queryKey: ['shop-shifts', shop?.id, days[0]], enabled: !!shop,
    queryFn: ({ signal }) => api<Shift[]>('/shops/' + shop!.id + '/shifts?' + new URLSearchParams({ from, to }), { signal }),
  });
  const wishes = useQuery({
    queryKey: ['shop-preferences', shop?.id, days[0]], enabled: !!shop,
    queryFn: ({ signal }) => api<ShiftPreference[]>('/shops/' + shop!.id + '/preferences?' + new URLSearchParams({ from: days[0], to: days[6] }), { signal }),
  });
  const draftShifts = (shifts.data ?? []).filter(s => s.status === 'Draft');
  const unassigned = draftShifts.filter(s => !s.assignedEmployeeId).length;
  const draftCount = draftShifts.length;

  function changed(message: string, warnings?: string[] | null) {
    setEditor(null);
    setConfirmation(false);
    setNotice({ message, warnings });
    for (const queryKey of [['shop-shifts'], workforceQueryKeys.schedule, ['assignment-candidates'], swapQueryKey]) {
      void client.invalidateQueries({ queryKey });
    }
  }
  const publish = useMutation({
    mutationFn: () => api<{ publishedCount: number }>('/shops/' + shop!.id + '/schedule/publish', { method: 'POST', body: JSON.stringify({ from, to }) }),
    onSuccess: result => changed('Опубликовано смен: ' + result.publishedCount),
  });
  function navigate(day: string | null) { setAnchor(day); setNotice(null); }

  const publishWeek = <Button variant="default" leftSection={<Send size={16} />} disabled={!draftCount || !shifts.isSuccess}
    onClick={() => { publish.reset(); setConfirmation(true); }}>Опубликовать неделю</Button>;

  return <section className={styles.page}>
    <header className={styles.heading}><h1>Планирование смен</h1>
      <Group gap="xs" className={styles.actions}>
        {shop && <Button leftSection={<Plus size={17} />} disabled={!shop.isActive} onClick={() => setEditor({ day: selectedDay, position: 'Barista' })}>Новая смена</Button>}
      </Group>
    </header>
    {shops.isPending && <Skeleton height={55} aria-label="Загрузка кофеен" />}
    {shops.isError && <QueryFailure title="Не удалось загрузить кофейни" error={shops.error} retry={() => void shops.refetch()} />}
    {shops.isSuccess && !shop && <Stack className={styles.blank} align="center" gap="sm">
      <img src="/coffee-mascot.webp" width="128" height="117" alt="" />
      <Text>{session?.position === 'Manager' ? 'Добавьте первую кофейню, чтобы составить расписание.' : 'Управляющий ещё не добавил кофейню.'}</Text>
      {session?.position === 'Manager' && <Button component={Link} to="/team" variant="light">Открыть команду</Button>}
    </Stack>}
    {shop && <>
      <div className={styles.location}>
        <Select aria-label="Кофейня" value={shop.id} leftSection={<Store size={18} />} allowDeselect={false} data={(shops.data ?? []).map(s => ({value:s.id,label:s.name}))}
          onChange={value => {setShopId(value); setNotice(null);}} />
        <span className={styles.address}><MapPin size={15} />{shop.address}</span>
        <span className={styles.hours}><Clock3 size={15} />{shop.openingTime.slice(0,5)}–{shop.closingTime.slice(0,5)} · {zone}</span>
      </div>
      {notice && <Alert color={notice.warnings?.length ? 'orange' : 'forest'} title={notice.message} role="status" withCloseButton closeButtonLabel="Закрыть сообщение" onClose={() => setNotice(null)}>
        {notice.warnings?.map(w => <div key={w}>{w}</div>)}</Alert>}
      <div className={styles.weekPanel}>
        <div className={styles.toolbar}>
          <div className={styles.dates}>
            <DatePickerInput aria-label="Выбрать неделю" leftSection={<CalendarDays size={19} />} value={selectedDay}
              dropdownType={compact ? 'modal' : 'popover'}
              modalProps={{ centered: true, xOffset: 6, title: 'Выбрать неделю', withCloseButton: true, closeButtonProps: { 'aria-label': 'Закрыть календарь' } }}
              valueFormatter={() => weekLabel(days)} onChange={value => { if(value) navigate(value); }} />
            <PeriodNavigation onPrevious={() => navigate(moveDate(selectedDay, -7))} onToday={() => navigate(null)}
              onNext={() => navigate(moveDate(selectedDay, 7))} />
          </div>
          {!compact && publishWeek}
        </div>
        {wishes.isError && <QueryFailure title="Пожелания команды не загрузились" error={wishes.error} retry={() => void wishes.refetch()} />}
        {shifts.isPending && <Skeleton height={220} aria-label="Загрузка расписания" />}
        {shifts.isError && <QueryFailure title="Не удалось загрузить расписание" error={shifts.error} retry={() => void shifts.refetch()} />}
        {shifts.isSuccess && <>
          <WeekPlanner compact={compact} shifts={shifts.data} preferences={wishes.data ?? []} days={days} today={today} selectedDay={selectedDay} zone={zone}
            canCreate={shop.isActive} onSelectDay={navigate} onPlan={setEditor}/>
          <footer className={styles.summary}><span>Смен за неделю <b>{shifts.data.length}</b></span><span>Черновиков <b>{draftCount}</b></span>
            {unassigned > 0 && <span>Без назначения <b>{unassigned}</b></span>}
            {!!wishes.data?.length && <span className={styles.wishLegend}><MessageSquareText size={14}/> Пожелания сотрудников</span>}
            {compact && publishWeek}
          </footer>
        </>}
      </div>
      {editor && <ShiftEditor shop={shop} day={editor.day} shift={editor.shift} initialPosition={editor.position} initialWindow={editor.window} initialEmployeeId={editor.employeeId}
        onClose={() => setEditor(null)} onChanged={changed} />}
      <Modal opened={confirmation} onClose={() => {if (!publish.isPending) setConfirmation(false);}} centered title="Опубликовать неделю?">
        <Stack><Text>{shop.name} · {weekLabel(days)}</Text>
          {unassigned > 0 ? <Alert color="orange">Осталось черновиков без исполнителя: {unassigned}. Назначьте сотрудников для публикации.</Alert>
            : <Text size="sm">В личных расписаниях сотрудников появятся смены. Готово к публикации: {draftCount}.</Text>}
          {publish.isError && <Alert color="red" role="alert">{publish.error.message}</Alert>}
          <Group justify="flex-end"><Button variant="default" disabled={publish.isPending} onClick={() => setConfirmation(false)}>Закрыть</Button>
            <Button disabled={unassigned > 0 || !draftCount} loading={publish.isPending} onClick={() => publish.mutate()}>Опубликовать</Button></Group>
        </Stack>
      </Modal>
    </>}
  </section>;
}
