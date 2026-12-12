import { Link, useSearchParams } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Alert, Button, Skeleton, Stack, Tabs, Text, Title } from '@mantine/core';
import { ArrowLeft, CircleCheck, Plus } from 'lucide-react';
import type { Session } from '@/entities/session';
import { swapQueryKey, type ShiftSwap } from '@/entities/shift-swap';
import { workforceQueryKeys } from '@/entities/workforce';
import { api } from '@/shared/api';
import { SwapCard } from './SwapCard';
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

const emptyMessages = {
  pending: ['Нет заявок на согласование', 'Здесь появятся обмены, на которые согласились оба бариста.'],
  history: ['История обменов пока пуста', 'Здесь сохраняются решения по заявкам.'],
  incoming: ['Входящих заявок пока нет', 'Когда коллега предложит обмен, вы сможете ответить здесь.'],
  outgoing: ['Исходящих заявок пока нет', 'Начните новый обмен и выберите смену коллеги в графике кофейни.'],
};

function priority(request: ShiftSwap) {
  if (request.status === 'PendingPeer') return 0;
  if (request.status === 'PendingManager') return 1;
  return 2;
}

export function SwapsPage({ session }: { session: Session }) {
  const manager = session.position === 'Manager';
  const [params, setParams] = useSearchParams();
  const firstView = manager ? 'pending' : 'incoming';
  const secondView = manager ? 'history' : 'outgoing';
  const view = params.get('view') === secondView ? secondView : firstView;
  const client = useQueryClient();
  const queryKey = [...swapQueryKey, 'requests', session.employeeId, session.position];
  const requests = useQuery({
    queryKey,
    queryFn: ({ signal }) => api<ShiftSwap[]>('/shifts/swaps', { signal }),
    staleTime: 0,
    refetchInterval: 30_000,
  });
  const action = useMutation({
    mutationFn: respond,
    onSuccess: updated => {
      client.setQueryData<ShiftSwap[]>(queryKey, rows => rows?.map(row => row.id === updated.id ? updated : row));
    },
    onSettled: async () => {
      await Promise.all([swapQueryKey, workforceQueryKeys.schedule, ['shop-shifts'], ['assignment-candidates']]
        .map(queryKey => client.invalidateQueries({ queryKey })));
    },
  });
  const rows = requests.data ?? [];
  const first = rows.filter(request => manager ? request.status === 'PendingManager' : request.targetShift.employeeId === session.employeeId);
  const second = rows.filter(request => manager ? priority(request) === 2 : request.offeredShift.employeeId === session.employeeId);
  const visible = (view === firstView ? first : second).sort((a, b) => priority(a) - priority(b));
  const pending = first.filter(request => manager || request.status === 'PendingPeer').length;
  const [emptyLabel, emptyDescription] = emptyMessages[view];

  function decisionButtons(request: ShiftSwap) {
    const canRespond = view === 'incoming' && request.status === 'PendingPeer';
    const canApprove = view === 'pending' && request.status === 'PendingManager';
    if (!canRespond && !canApprove) return null;
    const id = request.id;
    const saving = action.isPending && action.variables.id === id ? action.variables.decision : null;
    return <div className={css.actions}>
      <Button loading={saving === 'peer-accept' || saving === 'approve'} disabled={action.isPending}
        onClick={() => action.mutate({ id, decision: canRespond ? 'peer-accept' : 'approve' })}>
        {canRespond ? 'Согласиться' : 'Одобрить'}
      </Button>
      <Button variant="default" loading={saving === 'peer-reject' || saving === 'reject'} disabled={action.isPending}
        onClick={() => action.mutate({ id, decision: canRespond ? 'peer-reject' : 'reject' })}>
        Отклонить
      </Button>
    </div>;
  }

  return <section className={css.page}>
    {manager && <Button component={Link} to="/planner" size="compact-sm" variant="subtle" w="fit-content" leftSection={<ArrowLeft size={15} />}>
      К планированию
    </Button>}
    <div className={css.heading}>
      <Title order={1}>Обмены</Title>
      {!manager && <Button component={Link} to="/schedule?view=shop" leftSection={<Plus size={17} />}>Новый обмен</Button>}
    </div>
    <Tabs value={view} onChange={value => {
      if (value) {
        setParams(value === firstView ? {} : { view: value });
        if (!action.isPending) action.reset();
      }
    }}>
      <Tabs.List aria-label="Заявки на обмен">
        <Tabs.Tab value={firstView} rightSection={pending ? <span className={css.count} aria-hidden>{pending}</span> : undefined}>
          {manager ? 'На согласовании' : 'Входящие'}
        </Tabs.Tab>
        <Tabs.Tab value={secondView}>{manager ? 'История' : 'Исходящие'}</Tabs.Tab>
      </Tabs.List>
      <Tabs.Panel value={view} pt="md">
        <Stack>
          {action.isError && <Alert color="red" role="alert">{action.error.message}</Alert>}
          {action.isSuccess && <div role="status" className={css.success}>
            <CircleCheck size={17} aria-hidden />
            {action.data.status === 'PendingManager' ? 'Заявка передана управляющему.'
              : action.data.status === 'Approved' ? 'Обмен одобрен. Расписание обновлено.' : 'Заявка отклонена.'}
          </div>}
          {requests.isPending && <Skeleton height={210} role="status" aria-label="Загрузка заявок" />}
          {requests.isError && <Alert color="red" role="alert" title="Не удалось загрузить заявки">
            <Text size="sm">{requests.error.message}</Text>
            <Button size="xs" variant="subtle" onClick={() => void requests.refetch()}>Повторить</Button>
          </Alert>}
          {requests.isSuccess && !visible.length && <div className={css.empty}>
            <img src="/coffee-mascot.webp" width="104" height="95" alt="" />
            <Text fw={700}>{emptyLabel}</Text>
            <Text size="sm" c="dimmed">{emptyDescription}</Text>
          </div>}
          {visible.map(request => <SwapCard key={request.id} request={request} manager={manager}
            outgoing={view === 'outgoing'} actions={decisionButtons(request)} />)}
        </Stack>
      </Tabs.Panel>
    </Tabs>
  </section>;
}
