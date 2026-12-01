import { Alert, Badge, Button, Group, Paper, Skeleton, Stack, Text, Title } from '@mantine/core';
import { useInfiniteQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { notificationKey } from '@/entities/notification';
import { positionLabels, type Position } from '@/entities/workforce';
import { api } from '@/shared/api';
import { shiftTimeRange } from '@/shared/lib/shift-time-range';

const titles = {
  ShiftAssigned: 'Вам назначена смена',
  ShiftChanged: 'Ваша смена изменилась',
  ShiftReassigned: 'Ваша смена передана коллеге',
  ShiftCancelled: 'Ваша смена отменена',
  SwapApproved: 'Обмен одобрен. Ваша новая смена',
  SwapRejected: 'Обмен отклонён. Ваша смена сохраняется',
};

interface Notice {
  id: string;
  kind: keyof typeof titles;
  coffeeShopName: string;
  timeZoneId: string;
  startsAtUtc: string;
  endsAtUtc: string;
  requiredPosition: Position;
  createdAtUtc: string;
  readAtUtc: string | null;
}

interface InboxPage { items: Notice[]; nextCursor: string | null }

const received = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'medium', timeStyle: 'short' });

export function NotificationsPage({ employeeId }: { employeeId: string }) {
  const client = useQueryClient();
  const key = notificationKey(employeeId);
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
    mutationFn: (id: string) => api<void>('/notifications/my/' + id + '/read', { method: 'PUT' }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const rows = inbox.data?.pages.flatMap(page => page.items) ?? [];

  return <Stack component="section" maw={760}>
    <Title order={1}>Уведомления</Title>
    {inbox.isPending && <Skeleton height={74} aria-label="Загрузка уведомлений" role="status" />}
    {inbox.isError && <Alert color="red" role="alert" title="Не удалось загрузить уведомления">
      <Text size="sm">{inbox.error.message}</Text>
      <Button variant="subtle" size="xs" onClick={() => void inbox.refetch()}>Повторить</Button>
    </Alert>}
    {read.isError && <Alert color="red" role="alert">{read.error.message}</Alert>}
    {inbox.isSuccess && !rows.length && <Text c="dimmed">Уведомлений пока нет.</Text>}
    {rows.map(notice => <Paper key={notice.id} component="article" p="md" withBorder style={{ overflowWrap: 'anywhere' }}>
      <Stack gap="xs">
        <Group align="center" gap="xs">
          <Text component="h2" size="md" fw={700}>{titles[notice.kind]}</Text>
          {!notice.readAtUtc && <Badge variant="light" tt="none">Новое</Badge>}
        </Group>
        <div>
          <Text size="sm">{notice.coffeeShopName} · {positionLabels[notice.requiredPosition]}</Text>
          <Text size="sm">{shiftTimeRange(notice)}</Text>
        </div>
        <Group justify="space-between" gap="xs">
          <Text component="time" dateTime={notice.createdAtUtc} c="dimmed" size="xs">{received.format(new Date(notice.createdAtUtc))}</Text>
          {!notice.readAtUtc && <Button variant="subtle" size="xs" disabled={read.isPending} onClick={() => read.mutate(notice.id)}>
            Отметить прочитанным
          </Button>}
        </Group>
      </Stack>
    </Paper>)}
    {inbox.hasNextPage && <Button variant="default" loading={inbox.isFetchingNextPage} onClick={() => void inbox.fetchNextPage()}>
      Показать ещё
    </Button>}
  </Stack>;
}
