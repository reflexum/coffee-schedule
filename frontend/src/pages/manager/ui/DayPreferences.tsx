import { useState } from 'react';
import { Modal, Popover, Button } from '@mantine/core';
import { MessageSquareText, Clock3 } from 'lucide-react';
import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import type { ShiftPreference } from '@/entities/preference';
import type { PlanningSlot } from '../model/planning';
import styles from './manager.module.css';

interface Props {
  compact: boolean;
  day: string;
  items: ShiftPreference[];
  canCreate: boolean;
  onPlan: (slot: PlanningSlot) => void;
}

export function DayPreferences({ compact, day, items, onPlan, canCreate }: Props) {
  const [opened, setOpened] = useState(false);
  if (!items.length) return null;
  const date = format(parseISO(day), 'd MMMM', { locale: ru });
  const title = `Пожелания на ${date}`;
  const trigger = <button type="button" className={styles.wishCount} aria-label={`${title}: ${items.length}`}
    aria-haspopup="dialog" aria-expanded={opened} title={title} onClick={() => setOpened(!opened)}>
    <MessageSquareText size={14} aria-hidden /><span className={styles.wishLabel}>Пожелания</span>{items.length}
  </button>;
  const list = <ul className={styles.wishList}>{items.map(item => {
    const window = item.startTime && item.endTime
      ? { startTime: item.startTime.slice(0, 5), endTime: item.endTime.slice(0, 5) }
      : undefined;
    const wantsShift = item.type === 'Preferred';
    return <li key={item.id}>
      <b>{item.employeeName}</b>
      <div data-unavailable={!wantsShift}>
        <Clock3 size={13} />{wantsShift ? 'Хочет выйти' : 'Недоступность'} · {window ? window.startTime + '–' + window.endTime : 'весь день'}
      </div>
      {item.comment && <p>{item.comment}</p>}
      {wantsShift && canCreate && <Button size="compact-xs" variant="subtle" onClick={() => {
        setOpened(false);
        onPlan({ day, position: item.employeePosition, employeeId: item.employeeId, window });
      }}>Запланировать смену</Button>}
    </li>;
  })}</ul>;

  if (compact) return <>
    {trigger}
    <Modal opened={opened} onClose={() => setOpened(false)} title={title} centered size="sm"
      closeButtonProps={{ 'aria-label': 'Закрыть пожелания' }}>{list}</Modal>
  </>;

  return <Popover opened={opened} onChange={setOpened} width={300} withArrow shadow="md" position="bottom" trapFocus returnFocus>
    <Popover.Target>{trigger}</Popover.Target>
    <Popover.Dropdown role="dialog" aria-label={title}>
      <strong>{title}</strong>
      {list}
    </Popover.Dropdown>
  </Popover>;
}
