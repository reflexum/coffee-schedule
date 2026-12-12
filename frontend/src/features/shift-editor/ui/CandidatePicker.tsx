import { Radio, Text } from '@mantine/core';
import { CalendarCheck2, CalendarOff, CircleAlert, Clock3 } from 'lucide-react';
import { formatInTimeZone } from 'date-fns-tz';
import { ru } from 'date-fns/locale';
import { positionLabels } from '@/entities/workforce';
import { EmployeeAvatar } from '@/shared/ui';
import type { AssignmentCandidate, CandidatePreference } from '../model/assignment';
import styles from './editor.module.css';

function priority(candidate: AssignmentCandidate) {
  if (candidate.busyShifts.length) return 3;
  if (candidate.preferences.some(p => p.type === 'Unavailable')) return 2;
  if (candidate.preferences.some(p => p.type === 'Preferred')) return 0;
  return 1;
}

function preferenceWindow(p: CandidatePreference) {
  const date = new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short', timeZone: 'UTC' })
    .format(new Date(p.date + 'T00:00:00Z'));
  return date + ', ' + (p.startTime && p.endTime ? p.startTime.slice(0, 5) + '–' + p.endTime.slice(0, 5) : 'весь день');
}

function busyWindow(start: string, end: string, zone: string) {
  const lastDate = formatInTimeZone(start, zone, 'yyyy-MM-dd') === formatInTimeZone(end, zone, 'yyyy-MM-dd');
  return formatInTimeZone(start, zone, 'd MMM HH:mm', { locale: ru }) + '–' +
    formatInTimeZone(end, zone, lastDate ? 'HH:mm' : 'd MMM HH:mm', { locale: ru });
}

interface PickerProps {
  candidates: AssignmentCandidate[];
  selected: string;
  zone: string;
  disabled: boolean;
  allowUnassigned: boolean;
  onSelect: (id: string) => void;
}

export function CandidatePicker({ candidates, selected, zone, disabled, allowUnassigned, onSelect }: PickerProps) {
  const sorted = [...candidates].sort((a, b) => priority(a) - priority(b) || a.fullName.localeCompare(b.fullName, 'ru'));
  return <fieldset className={styles.people} disabled={disabled} aria-label="Выбор сотрудника">
    {allowUnassigned && <label className={styles.unassigned}>
      <Radio checked={!selected} name="assigned-employee" onChange={() => onSelect('')} aria-label="Без назначения" />
      <span>Без назначения</span>
    </label>}
    {!sorted.length && <Text size="sm" c="dimmed" py="sm">За кофейней не закреплены сотрудники с подходящей должностью.</Text>}
    {sorted.map(person => {
      const busy = person.busyShifts.length > 0;
      const checked = !busy && selected === person.employeeId;
      return <label key={person.employeeId} className={styles.person} data-selected={checked || undefined} data-busy={busy || undefined}>
        <Radio name="assigned-employee" checked={checked} disabled={busy || disabled}
          aria-label={person.fullName} aria-describedby={'availability-' + person.employeeId} onChange={() => { if (!busy) onSelect(person.employeeId); }} />
        <EmployeeAvatar name={person.fullName} photo={person.avatar} size={32} />
        <span className={styles.personBody} id={'availability-' + person.employeeId}>
          <strong>{person.fullName}</strong>
          <span className={styles.role}>{positionLabels[person.position]}</span>
          {person.medicalExpired && <span className={styles.unavailable}>
            <CircleAlert size={14} /><span>На дату смены просрочен медосмотр</span>
          </span>}
          {person.busyShifts.map((s, i) => <span key={i} className={styles.busy}>
            <Clock3 size={14}/><span>Занят · {s.coffeeShopName} · {busyWindow(s.startsAtUtc, s.endsAtUtc, zone)}</span>
          </span>)}
          {person.preferences.map((p, i) => <span key={i} className={p.type === 'Preferred' ? styles.preferred : styles.unavailable}>
            {p.type === 'Preferred' ? <CalendarCheck2 size={14}/> : <CalendarOff size={14}/>}
            <span>{p.type === 'Preferred' ? 'Хочет выйти' : 'Недоступность'} · {preferenceWindow(p)}
              {p.comment && <span className={styles.comment}>{p.comment}</span>}
            </span>
          </span>)}
        </span>
      </label>;
    })}
  </fieldset>;
}
