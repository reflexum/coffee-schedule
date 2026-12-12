import { format, parseISO } from 'date-fns';
import { ru } from 'date-fns/locale';
import { shiftCount } from '../lib/shift-count';
import css from './calendar.module.css';

interface Props {
  days: string[];
  today: string;
  selected: string | null;
  counts: number[];
  onSelect: (date: string) => void;
}

export function WeekStrip({ days, today, selected, counts, onSelect }: Props) {
  return <div className={css.week} role="group" aria-label="Дни недели">
    {days.map((day, index) => {
      const date = parseISO(day);
      const count = counts[index];
      const label = format(date, 'EEEE, d MMMM', { locale: ru });
      return <button type="button" key={day} aria-pressed={day === selected}
        aria-current={day === today ? 'date' : undefined}
        aria-label={count ? label + ', ' + shiftCount(count) : label} onClick={() => onSelect(day)}>
        <span>{format(date, 'EEEEEE', { locale: ru })}</span>
        <strong>{date.getDate()}</strong>
        <i data-shift={count > 0 || undefined} />
      </button>;
    })}
  </div>;
}
