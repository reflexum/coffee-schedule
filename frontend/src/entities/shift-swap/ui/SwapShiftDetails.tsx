import type { ReactNode } from 'react';
import { formatInTimeZone } from 'date-fns-tz';
import { ru } from 'date-fns/locale';
import { Store } from 'lucide-react';
import { readableTimeZone } from '@/shared/lib/time-zone';
import type { SwapShift } from '../model/swap';
import css from './details.module.css';

export function SwapShiftDetails({ shift, label }: { shift: SwapShift; label?: ReactNode }) {
  const zone = readableTimeZone(shift.timeZoneId);
  const from = (pattern: string) => formatInTimeZone(shift.startsAtUtc, zone, pattern, { locale: ru });
  const to = (pattern: string) => formatInTimeZone(shift.endsAtUtc, zone, pattern, { locale: ru });
  const overnight = from('yyyy-MM-dd') !== to('yyyy-MM-dd');
  const startOffset = from('O');
  const endOffset = to('O');
  return <span className={css.details}>
    {label && <span className={css.label}>{label}</span>}
    <span className={css.date}>{from('EEEEEE, d MMMM yyyy')}</span>
    <span className={css.interval}>
      <strong><time dateTime={shift.startsAtUtc}>{from('HH:mm')}</time> — <time dateTime={shift.endsAtUtc}>
        {to('HH:mm')}{overnight && ' · ' + to('d MMM')}
      </time></strong>
      <small>{startOffset === endOffset ? startOffset : `${startOffset} → ${endOffset}`}</small>
    </span>
    <span className={css.shop}><Store size={15} aria-hidden /><span>{shift.coffeeShopName}</span></span>
  </span>;
}
