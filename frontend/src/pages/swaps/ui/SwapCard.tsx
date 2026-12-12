import type { ReactNode } from 'react';
import { Alert } from '@mantine/core';
import { ArrowLeftRight, TriangleAlert } from 'lucide-react';
import { SwapShiftDetails, swapStatusLabels, type ShiftSwap } from '@/entities/shift-swap';
import { EmployeeAvatar } from '@/shared/ui';
import css from './swaps.module.css';

const createdDate = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });

const hints = {
  Approved: 'Расписание обновлено.',
  PendingManager: 'До одобрения управляющим работайте по прежнему графику.',
  Rejected: 'Обмен не состоялся. Назначения не изменились.',
  Expired: 'Одна из смен изменилась, была отменена или уже началась.',
};

function Person({ name }: { name: string }) {
  return <><EmployeeAvatar name={name} size={27} /><strong>{name}</strong></>;
}

interface Props {
  request: ShiftSwap;
  manager: boolean;
  outgoing: boolean;
  actions?: ReactNode;
}

export function SwapCard({ request, manager, outgoing, actions }: Props) {
  const { status, offeredShift, targetShift } = request;
  const mine = outgoing ? offeredShift : targetShift;
  const peer = outgoing ? targetShift : offeredShift;
  const closed = status === 'Rejected' || status === 'Expired';
  const approved = status === 'Approved';
  const waiting = status === 'PendingPeer' && !outgoing;
  const firstLabel = approved ? 'Вы отдали' : closed ? 'Ваша смена в заявке' : 'Вы отдаёте';
  const secondLabel = approved ? 'Вы получили' : closed ? 'Смена коллеги' : 'Вы берёте';
  const hint = status === 'PendingPeer' ? (waiting
    ? 'После вашего согласия заявку рассмотрит управляющий.'
    : 'Если коллега согласится, заявка перейдёт к управляющему.')
    : hints[status];

  return <article className={css.request} aria-label={`Обмен сменами (${offeredShift.employeeName}, ${targetShift.employeeName})`}>
    <header className={css.header}>
      <div>
        <div className={css.title}>
          {manager ? (closed ? 'Смены в заявке' : 'Кто выйдет после обмена') : <Person name={peer.employeeName} />}
        </div>
        <time dateTime={request.createdAtUtc}>Заявка от {createdDate.format(new Date(request.createdAtUtc))}</time>
      </div>
      <span className={css.badge} data-status={status}>{waiting ? 'Ждёт вашего ответа' : swapStatusLabels[status]}</span>
    </header>
    <div className={css.pair}>
      {manager ? <>
        <SwapShiftDetails shift={closed ? offeredShift : targetShift} label={<Person name={offeredShift.employeeName} />} />
        <ArrowLeftRight size={18} aria-hidden />
        <SwapShiftDetails shift={closed ? targetShift : offeredShift} label={<Person name={targetShift.employeeName} />} />
      </> : <>
        <SwapShiftDetails shift={mine} label={firstLabel} />
        <ArrowLeftRight size={18} aria-hidden />
        <SwapShiftDetails shift={peer} label={secondLabel} />
      </>}
    </div>
    {manager && status === 'PendingManager' && !!request.warnings?.length &&
      <Alert color="orange" icon={<TriangleAlert size={18} />} title="Проверьте медосмотр" role="alert">
        {request.warnings.map((warning, index) => <div key={index}>{warning}</div>)}
        Обмен можно одобрить с этим предупреждением.
      </Alert>}
    <footer className={css.footer}>
      <p>{manager && status === 'PendingManager' ? 'Оба бариста согласны. Одобрение сразу изменит расписание.' : hint}</p>
      {actions}
    </footer>
  </article>;
}
