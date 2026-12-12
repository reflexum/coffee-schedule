import { ChevronLeft, ChevronRight } from 'lucide-react';
import css from './calendar.module.css';

interface Props {
  month?: boolean;
  onPrevious: () => void;
  onNext: () => void;
  onToday: () => void;
}

export function PeriodNavigation({ month, onPrevious, onNext, onToday }: Props) {
  return <div className={css.stepper}>
    <button type="button" aria-label={month ? 'Предыдущий месяц' : 'Предыдущая неделя'} onClick={onPrevious}>
      <ChevronLeft size={18} />
    </button>
    <button type="button" onClick={onToday}>{month ? 'Этот месяц' : 'Сегодня'}</button>
    <button type="button" aria-label={month ? 'Следующий месяц' : 'Следующая неделя'} onClick={onNext}>
      <ChevronRight size={18} />
    </button>
  </div>;
}
