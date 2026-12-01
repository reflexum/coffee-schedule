import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Badge, Button, Group, Skeleton, Stack, Tabs, Text, Title } from '@mantine/core';
import { ArrowLeft } from 'lucide-react';
import type { Session } from '@/entities/session';
import { SwapShiftDetails, swapQueryKey, swapStatusLabels, type ShiftSwap } from '@/entities/shift-swap';
import { workforceQueryKeys } from '@/entities/workforce';
import { api } from '@/shared/api';
import css from './swaps.module.css';

type Decision = 'peer-accept' | 'peer-reject' | 'approve' | 'reject';

function respond({ id, decision }: { id: string; decision: Decision }) {
  if (decision === 'peer-accept' || decision === 'peer-reject') {
    return api<ShiftSwap>(`/shifts/swaps/${id}/peer-response`, {
      method: 'PUT', body: JSON.stringify({ accept: decision === 'peer-accept' }),
    });
  }
  return api<ShiftSwap>(`/shifts/swaps/${id}/${decision}`, { method: 'PUT' });
}

const statusColors = { PendingPeer: 'gray', PendingManager: 'orange', Approved: 'forest', Rejected: 'red', Expired: 'gray' };
const createdDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

export function SwapsPage({ session }: { session: Session }) {
  const manager = session.position === 'Manager';
  const [params, setParams] = useSearchParams();
  const firstView = manager ? 'pending' : 'incoming';
  const secondView = manager ? 'history' : 'outgoing';
  const view = params.get('view') === secondView ? secondView : firstView;
  const client = useQueryClient();
  const requests = useQuery({
    queryKey: [...swapQueryKey, 'requests', session.employeeId, session.position],
    queryFn: ({ signal }) => api<ShiftSwap[]>('/shifts/swaps', { signal }),
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const action = useMutation({
    mutationFn: respond,
    onSettled: async () => {
      await Promise.all([swapQueryKey, workforceQueryKeys.schedule, ['shop-shifts'], ['assignment-candidates']]
        .map(queryKey => client.invalidateQueries({ queryKey })));
    },
  });
  const visible = (requests.data ?? []).filter(request => {
    if (manager) {
      return view === 'pending' ? request.status === 'PendingManager'
        : request.status !== 'PendingManager' && request.status !== 'PendingPeer';
    }
    return view === 'incoming' ? request.targetShift.employeeId === session.employeeId
      : request.offeredShift.employeeId === session.employeeId;
  });
  const emptyMessages = {
    pending: 'Заявок на согласование пока нет.',
    history: 'История обменов пока пуста.',
    incoming: 'Входящих заявок пока нет.',
    outgoing: 'Исходящих заявок пока нет. Предложите обмен в графике кофейни.',
  };

  return <section className={css.page}>
    {manager && <Button component={Link} to="/planner" size="compact-sm" variant="subtle" w="fit-content" leftSection={<ArrowLeft size={15} />}>
      К планированию
    </Button>}
    <Title order={1}>Обмены</Title>
    <Tabs value={view} onChange={value => {
      if (value) {
        setParams(value === firstView ? {} : { view: value });
        if (!action.isPending) action.reset();
      }
    }}>
      <Tabs.List aria-label="Заявки на обмен">
        <Tabs.Tab value={firstView}>{manager ? 'На согласовании' : 'Входящие'}</Tabs.Tab>
        <Tabs.Tab value={secondView}>{manager ? 'История' : 'Исходящие'}</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value={view} pt="md">
        <Stack>
          {action.isError && <Alert color="red" role="alert">{action.error.message}</Alert>}
          {action.isSuccess && <Text size="sm" c="forest.8" role="status">{action.data.status === 'PendingManager'
            ? 'Заявка передана управляющему.' : 'Решение сохранено.'}</Text>}
          {requests.isPending && <Skeleton height={80} role="status" aria-label="Загрузка заявок" />}
          {requests.isError && <Alert color="red" role="alert" title="Не удалось загрузить заявки">
            <Text size="sm">{requests.error.message}</Text>
            <Button size="xs" variant="subtle" onClick={() => void requests.refetch()}>Повторить</Button>
          </Alert>}
          {requests.isSuccess && !visible.length && <Text c="dimmed" size="sm" py="md">{emptyMessages[view]}</Text>}
          {visible.map(request => {
            const outgoing = request.offeredShift.employeeId === session.employeeId;
            const canRespond = !manager && !outgoing && request.status === 'PendingPeer';
            const canApprove = manager && request.status === 'PendingManager';
            return <article className={css.request} key={request.id} aria-label={`Обмен сменами (${request.offeredShift.employeeName}, ${request.targetShift.employeeName})`}>
              <Group justify="space-between" gap="xs">
                <Badge variant="light" color={statusColors[request.status]} tt="none">{swapStatusLabels[request.status]}</Badge>
                <Text size="xs" c="dimmed">Заявка от {createdDate.format(new Date(request.createdAtUtc))}</Text>
              </Group>
              <div className={css.pair}>
                <SwapShiftDetails shift={request.offeredShift} label={manager ? 'Смена инициатора' : outgoing ? 'Ваша смена' : 'Смена коллеги'} />
                <SwapShiftDetails shift={request.targetShift} label={manager ? 'Запрошенная смена' : outgoing ? 'Смена коллеги' : 'Ваша смена'} />
              </div>
              {canApprove && request.warnings?.map(warning => <Alert key={warning} color="orange">{warning}</Alert>)}
              {(canRespond || canApprove) && <Group gap="xs">
                <Button disabled={action.isPending} onClick={() => action.mutate({ id: request.id, decision: canRespond ? 'peer-accept' : 'approve' })}>
                  {canRespond ? 'Согласиться' : 'Одобрить'}
                </Button>
                <Button variant="default" disabled={action.isPending} onClick={() => action.mutate({ id: request.id, decision: canRespond ? 'peer-reject' : 'reject' })}>
                  Отклонить
                </Button>
              </Group>}
            </article>;
          })}
        </Stack>
      </Tabs.Panel>
    </Tabs>
  </section>;
}
