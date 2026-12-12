import { CalendarClock, CalendarHeart, CircleAlert, FileQuestion } from 'lucide-react';
import type { EmployeeDocuments } from '../api/profile';
import styles from './medical.module.css';

type MedicalInfo = Pick<EmployeeDocuments, 'medicalStatus' | 'medicalValidUntil' | 'medicalReminder' | 'daysLeft'>;

const days = new Intl.PluralRules('ru');

function remaining(count: number | null | undefined) {
  if (count === 0) return 'Истекает сегодня';
  if (count === 1) return 'Истекает завтра';
  if (count == null) return 'Скоро истекает';
  const form = days.select(count);
  return `Осталось ${count} ${form === 'few' ? 'дня' : 'дней'}`;
}

function describe(medical: MedicalInfo) {
  const date = medical.medicalValidUntil?.split('-').reverse().join('.');
  if (!date || medical.medicalStatus === 'Unknown') return {
    icon: FileQuestion, tone: 'unknown', title: 'Нет сведений', detail: 'Нет сведений',
    hint: 'Сообщите управляющему дату окончания медосмотра.',
  };
  if (medical.medicalStatus === 'Expired') return {
    icon: CircleAlert, tone: 'expired', title: 'Просрочена', detail: 'Просрочен, действовал до ' + date,
    hint: 'После медосмотра передайте новую дату управляющему.',
  };
  const detail = 'Действителен до ' + date;
  if (medical.medicalReminder === 'Expiring') return {
    icon: CalendarClock, tone: 'expiring', title: remaining(medical.daysLeft), detail,
    hint: 'Запланируйте медосмотр и передайте новую дату управляющему.',
  };
  return { icon: CalendarHeart, tone: 'valid', title: 'Действует', detail };
}

export function MedicalSummary({ medical, compact }: { medical: MedicalInfo; compact?: boolean }) {
  const { icon: Icon, tone, title, detail, hint } = describe(medical);
  const date = medical.medicalValidUntil;
  if (compact) return <span className={styles.compact} data-tone={tone}>
    <Icon size={16} aria-hidden />
    <span>{title}{date && <> · <time dateTime={date}>{date.split('-').reverse().join('.')}</time></>}</span>
  </span>;

  return <div className={styles.summary} data-tone={tone}>
    <Icon size={20} aria-hidden />
    <div>
      <strong>Медкнижка{tone !== 'unknown' && ' · ' + title.toLocaleLowerCase('ru')}</strong>
      <div>Медосмотр · {detail}</div>
      {hint && <p>{hint}</p>}
    </div>
  </div>;
}
