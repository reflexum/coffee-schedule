import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { formatInTimeZone } from 'date-fns-tz';
import { Coffee, Sprout, KeyRound, Plus } from 'lucide-react';
import { shiftStatusLabels, type Shift } from '@/features/shift-editor';
import { positionLabels, type Position } from '@/entities/workforce';
import type { ShiftPreference } from '@/entities/preference';
import { localMidnight, moveDate } from '@/shared/lib/calendar-week';
import { EmployeeAvatar } from '@/shared/ui';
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
  const visible = compact ? [selectedDay] : days;
  const columns = visible.map(day => ({
    day, date: parseISO(day), start: Date.parse(localMidnight(day, zone)), end: Date.parse(localMidnight(moveDate(day, 1), zone)),
  }));

  return <div className={styles.board}>
    {compact && <div className={styles.daysNav} aria-label="Дни недели">{days.map(day => <button
      key={day} type="button" aria-pressed={day === selectedDay} aria-label={format(parseISO(day), 'EEEE, d MMMM', { locale: ru })}
      onClick={() => onSelectDay(day)}>
      <span>{format(parseISO(day), 'EEEEEE', { locale: ru })}</span><b>{parseISO(day).getDate()}</b>
    </button>)}</div>}
    <table className={styles.week} aria-label="Расписание по должностям">
      <thead><tr><th scope="col">Должность</th>
        {columns.map(({ day, date }) => <th scope="col" key={day} data-today={day===today}>
          <div className={styles.dateCell}><span>{format(date, compact ? 'EEEE, d MMMM' : 'EEEEEE, d', { locale: ru })}</span>
            <DayPreferences compact={compact} day={day} items={preferences.filter(item => item.date === day)} canCreate={canCreate} onPlan={onPlan}/>
          </div>
        </th>)}
      </tr></thead>
      <tbody>{boardRows.map(row => {
        const Icon = roleIcons[row.position];
        return <tr key={row.position}><th scope="row"><Icon size={17} aria-hidden /><span>{row.label}</span></th>
          {columns.map(({ day, date, start, end }) => {
            const positions: readonly Position[] = row.positions;
            const inCell = shifts.filter(s => positions.includes(s.requiredPosition) && Date.parse(s.startsAtUtc) < end && start < Date.parse(s.endsAtUtc));
            const addLabel = `Добавить смену: ${row.label}, ${format(date, 'd MMMM', { locale: ru })}`;
            return <td key={day} data-today={day===today}><div className={styles.slots}>
              {inCell.map(shift => {
                const from = Date.parse(shift.startsAtUtc) < start ? '00:00' : formatInTimeZone(shift.startsAtUtc, zone, 'HH:mm');
                const to = Date.parse(shift.endsAtUtc) >= end ? '24:00' : formatInTimeZone(shift.endsAtUtc, zone, 'HH:mm');
                const name = shift.assignedEmployeeName ?? 'Без назначения';
                return <button key={shift.id} className={styles.shift} data-status={shift.status} type="button"
                  aria-label={`${name}, ${from}–${to}, ${positionLabels[shift.requiredPosition]}, ${shiftStatusLabels[shift.status]}`}
                  onClick={() => onPlan({ day, position: shift.requiredPosition, shift })}>
                  <span className={styles.assignee}>
                    {shift.assignedEmployeeId && <EmployeeAvatar name={name} photo={shift.assignedEmployeeAvatar} size={22} />}
                    <b>{name}</b>
                  </span>
                  <span className={styles.shiftTime}>{from}–{to}</span>
                  {row.positions.length > 1 && <small>{positionLabels[shift.requiredPosition]}</small>}
                  {shift.status !== 'Published' && <small>{shiftStatusLabels[shift.status]}</small>}
                </button>;
              })}
              {canCreate && <button className={styles.addSlot} data-empty={!inCell.length} type="button" aria-label={addLabel} title={addLabel}
                onClick={() => onPlan({ day, position: row.position })}><Plus size={14} /></button>}
              {!canCreate && !inCell.length && <span aria-label="Нет смен">—</span>}
            </div></td>;
          })}
        </tr>;
      })}</tbody>
    </table>
  </div>;
}
