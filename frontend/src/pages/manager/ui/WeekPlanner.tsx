import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { formatInTimeZone } from 'date-fns-tz';
import { Coffee, Sprout, KeyRound, Plus } from 'lucide-react';
import { shiftStatusLabels, type Shift } from '@/features/shift-editor';
import { positionLabels, type Position } from '@/entities/workforce';
import type { ShiftPreference } from '@/entities/preference';
import { localMidnight, moveDate } from '@/shared/lib/calendar-week';
import { EmployeeAvatar, WeekStrip } from '@/shared/ui';
import { boardRows, type PlanningSlot } from '../model/planning';
import { DayPreferences } from './DayPreferences';
import styles from './manager.module.css';

interface Props {
  compact: boolean;
  shifts: Shift[];
  preferences: ShiftPreference[];
  days: string[];
  selectedDay: string;
  today: string;
  zone: string;
  canCreate: boolean;
  onSelectDay: (day: string) => void;
  onPlan: (slot: PlanningSlot) => void;
}

const roleIcons = { Barista: Coffee, ShiftLead: KeyRound, Trainee: Sprout } as const;

export function WeekPlanner({ compact, shifts, preferences, days, selectedDay, today, zone, canCreate, onSelectDay, onPlan }: Props) {
  const week = days.map(day => {
    const start = Date.parse(localMidnight(day, zone));
    const end = Date.parse(localMidnight(moveDate(day, 1), zone));
    const rows = shifts.filter(s => Date.parse(s.startsAtUtc) < end && start < Date.parse(s.endsAtUtc));
    return { day, date: parseISO(day), start, end, rows };
  });
  const columns = compact ? week.filter(column => column.day === selectedDay) : week;

  function addShift(day: string, row: typeof boardRows[number], empty: boolean) {
    const label = `Добавить смену: ${row.label}, ${format(parseISO(day), 'd MMMM', { locale: ru })}`;
    return <button className={styles.addSlot} data-empty={empty} type="button" aria-label={label} title={label}
      onClick={() => onPlan({ day, position: row.position })}><Plus size={compact ? 18 : 15} /></button>;
  }

  return <div className={styles.board}>
    {compact && <WeekStrip days={days} today={today} selected={selectedDay} onSelect={onSelectDay}
      counts={week.map(column => column.rows.length)} />}
    <table className={styles.week} aria-label="Расписание по должностям">
      <thead><tr>{!compact && <th scope="col">Должность</th>}
        {columns.map(({ day, date }) => <th scope="col" colSpan={compact ? 2 : 1} key={day} data-today={day===today}>
          <div className={styles.dateCell}><span>{compact ? format(date, 'EEEE, d MMMM', { locale: ru }) :
            <>{format(date, 'EEEEEE', { locale: ru })} <b>{date.getDate()}</b></>}</span>
            <DayPreferences compact={compact} day={day} items={preferences.filter(item => item.date === day)} canCreate={canCreate} onPlan={onPlan}/>
          </div>
        </th>)}
      </tr></thead>
      <tbody>{boardRows.map(row => {
        const Icon = roleIcons[row.position];
        return <tr key={row.position}>
          <th scope="row">
            <Icon size={17} aria-hidden /><span>{row.label}</span>
            {compact && canCreate && addShift(selectedDay, row, false)}
          </th>
          {columns.map(({ day, rows, start, end }) => {
            const positions: readonly Position[] = row.positions;
            const inCell = rows.filter(s => positions.includes(s.requiredPosition));
            return <td key={day} data-today={day===today}><div className={styles.slots}>
              {inCell.map(shift => {
                const from = Date.parse(shift.startsAtUtc) < start ? '00:00' : formatInTimeZone(shift.startsAtUtc, zone, 'HH:mm');
                const to = Date.parse(shift.endsAtUtc) >= end ? '24:00' : formatInTimeZone(shift.endsAtUtc, zone, 'HH:mm');
                const name = shift.assignedEmployeeName ?? 'Без назначения';
                return <button key={shift.id} className={styles.shift} data-status={shift.status} type="button"
                  aria-label={`${name}, ${from}–${to}, ${positionLabels[shift.requiredPosition]}, ${shiftStatusLabels[shift.status]}`}
                  onClick={() => onPlan({ day, position: shift.requiredPosition, shift })}>
                  <span className={styles.assignee}>
                    {shift.assignedEmployeeId && <EmployeeAvatar name={name} photo={shift.assignedEmployeeAvatar} size={compact ? 28 : 22} />}
                    <b>{name}</b>
                  </span>
                  <span className={styles.shiftTime}>{from}–{to}</span>
                  {row.positions.length > 1 && <small>{positionLabels[shift.requiredPosition]}</small>}
                  {shift.status !== 'Published' && <small>{shiftStatusLabels[shift.status]}</small>}
                </button>;
              })}
              {!compact && canCreate && addShift(day, row, !inCell.length)}
              {!canCreate && !inCell.length && <span aria-label="Нет смен">—</span>}
            </div></td>;
          })}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
