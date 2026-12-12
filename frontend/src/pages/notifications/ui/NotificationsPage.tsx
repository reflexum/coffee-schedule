import { Link } from 'react-router-dom';
import { Alert, Button, Skeleton, Text, Title } from '@mantine/core';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeftRight, Bell, CalendarCheck, CalendarClock, CalendarX, CheckCheck, ChevronRight, HeartPulse, UsersRound } from 'lucide-react';
import { notificationKey } from '@/entities/notification';
import type { Session } from '@/entities/session';
import { pendingSwapsQuery } from '@/entities/shift-swap';
import { positionLabels, type Position } from '@/entities/workforce';
import { api } from '@/shared/api';
import { shiftTimeRange } from '@/shared/lib/shift-time-range';
import styles from './notifications.module.css';

const kinds = {
  ShiftAssigned: { title: 'Вам назначена смена', icon: CalendarCheck },
  ShiftChanged: { title: 'Ваша смена изменилась', icon: CalendarClock },
  ShiftReassigned: { title: 'Ваша смена передана коллеге', icon: ArrowLeftRight },
  ShiftCancelled: { title: 'Ваша смена отменена', icon: CalendarX },
  SwapApproved: { title: 'Обмен одобрен. Ваша новая смена', icon: ArrowLeftRight },
  SwapRejected: { title: 'Обмен отклонён. Ваша смена сохраняется', icon: ArrowLeftRight },
};

interface Notice {
  id: string;
  kind: keyof typeof kinds;
  coffeeShopName: string;
  timeZoneId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  requiredPosition: Position;
  createdAtUtc: string;
  readAtUtc: string | null;
}

interface Reminder {
  kind: 'Expiring' | 'Expired';
  medicalValidUntil: string;
  daysLeft: number;
  readAtUtc: string | null;
}

interface InboxPage {
  items: Notice[];
  nextCursor: string | null;
  medicalReminder?: Reminder | null;
  teamMedicalCount?: number;
}

const received = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });
const plural = new Intl.PluralRules('ru');

function deadline({ kind, daysLeft }: Reminder) {
  if (kind === 'Expired') return 'Медосмотр просрочен';
  if (daysLeft === 0) return 'Срок медосмотра истекает сегодня';
  if (daysLeft === 1) return 'Срок медосмотра истекает завтра';
  return 'Срок медосмотра истекает через ' + daysLeft + (plural.select(daysLeft) === 'few' ? ' дня' : ' дней');
}

function markRead(item: Notice | Reminder) {
  if ('id' in item) return api<void>('/notifications/my/' + item.id + '/read', { method: 'PUT' });
  return api<void>('/notifications/my/medical/read', {
    method: 'PUT', body: JSON.stringify({ kind: item.kind, medicalValidUntil: item.medicalValidUntil }),
  });
}

function PendingActions({ session, teamMedicalCount }: { session: Session; teamMedicalCount?: number }) {
  const manager = session.position === 'Manager';
  const swaps = useQuery(pendingSwapsQuery(session.employeeId, session.position));
  const upcoming = manager ? teamMedicalCount ?? 0 : 0;
  if (!upcoming && !swaps.data) return null;
  return <div className={styles.actions}>
    {!!swaps.data && <Link to={manager ? '/planner/swaps' : '/swaps'}>
      <ArrowLeftRight size={21} />
      <span><strong>Обмены сменами</strong>{manager ? 'На согласовании' : 'Ждут ответа'} · {swaps.data}</span>
      <ChevronRight size={18} />
    </Link>}
    {upcoming > 0 && <Link to="/team?view=medical">
      <UsersRound size={21} />
      <span><strong>Медкнижки команды</strong>Требуют внимания · {upcoming}</span>
      <ChevronRight size={18} />
    </Link>}
  </div>;
}

export function NotificationsPage({ session }: { session: Session }) {
  const client = useQueryClient();
  const key = notificationKey(session.employeeId);
  const inbox = useInfiniteQuery({
    queryKey: [...key, 'list'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam, signal }) =>
      api<InboxPage>('/notifications/my' + (pageParam ? '?before=' + pageParam : ''), { signal }),
    getNextPageParam: last => last.nextCursor,
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const read = useMutation({
    mutationFn: markRead,
    onSettled: () => client.invalidateQueries({ queryKey: key }),
  });
  const rows = inbox.data?.pages.flatMap(page => page.items) ?? [];
  const reminder = inbox.data?.pages[0]?.medicalReminder;
  const badge = <span className={styles.badge}>Новое</span>;
  function readButton(item: Notice | Reminder) {
    return !item.readAtUtc && <Button variant="subtle" size="xs" leftSection={<CheckCheck size={17} />}
      disabled={read.isPending} loading={read.isPending && read.variables === item} onClick={() => read.mutate(item)}>
      Отметить прочитанным
    </Button>;
  }

  return <section className={styles.page}>
    <Title order={1}>Уведомления</Title>
    <PendingActions session={session} teamMedicalCount={inbox.data?.pages[0]?.teamMedicalCount} />
    {inbox.isPending && <Skeleton height={98} aria-label="Загрузка уведомлений" role="status" />}
    {inbox.isError && <Alert color="red" role="alert" title="Не удалось загрузить уведомления">
      <Text size="sm">{inbox.error.message}</Text>
      <Button variant="subtle" size="xs" onClick={() => void inbox.refetch()}>Повторить</Button>
    </Alert>}
    {read.isError && <Alert color="red" role="alert" withCloseButton onClose={() => read.reset()}>{read.error.message}</Alert>}
    {reminder && <article className={styles.reminder} data-expired={reminder.kind === 'Expired'}>
      <span className={styles.icon}><HeartPulse size={22} /></span>
      <div className={styles.title}><h2>{deadline(reminder)}</h2>{!reminder.readAtUtc && badge}</div>
      <div className={styles.description}>
        <strong>Медкнижка · {reminder.kind === 'Expired' ? 'Действовала' : 'Действует'} по {reminder.medicalValidUntil.split('-').reverse().join('.')} включительно</strong>
        <p>После медосмотра передайте новую дату управляющему.</p>
      </div>
      <div className={styles.footer}>
        <Link to="/profile#documents">Мои документы <ChevronRight size={16} /></Link>
        {readButton(reminder)}
      </div>
    </article>}
    {inbox.isSuccess && !rows.length && !reminder && <div className={styles.empty}>
      <Bell size={32} strokeWidth={1.5} /><strong>Уведомлений пока нет.</strong>
    </div>}
    {rows.length > 0 && <div className={styles.feed}>
      {rows.map(notice => {
        const { title, icon: Icon } = kinds[notice.kind];
        return <article key={notice.id} className={styles.row} data-read={!!notice.readAtUtc}>
          <span className={styles.icon}><Icon size={20} /></span>
          <div className={styles.title}><h2>{title}</h2>{!notice.readAtUtc && badge}</div>
          <div className={styles.description}>
            <strong>{notice.coffeeShopName} · {positionLabels[notice.requiredPosition]}</strong>
            <p>{shiftTimeRange(notice)}</p>
          </div>
          <div className={styles.footer}>
            <time dateTime={notice.createdAtUtc}>{received.format(new Date(notice.createdAtUtc))}</time>
            {readButton(notice)}
          </div>
        </article>;
      })}
    </div>}
    {inbox.hasNextPage && <Button variant="default" loading={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>
      Показать ещё
    </Button>}
  </section>;
}
