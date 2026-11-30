import { describe, expect, it } from 'vitest';
import { instant } from '@/features/shift-editor/model/shift-time';

describe('время в редакторе смены', () => {
  const zone = 'Europe/Berlin';

  it.each([null, '', 'not a date'])('отклоняет пустое или некорректное значение %s', (value) => {
    expect(instant(value, zone)).toBeNull();
  });

  it('переводит локальное время кофейни в UTC', () => {
    expect(instant('2026-07-14 08:15:00', zone)).toBe('2026-07-14T06:15:00.000Z');
  });

  it('отклоняет время внутри пропущенного весеннего часа', () => {
    expect(instant('2026-03-29 02:30:00', zone)).toBeNull();
  });

  it.each(['2026-10-25T00:30:00Z', '2026-10-25T01:30:00Z'])(
    'сохраняет момент %s при повторе осеннего часа',
    (original) => {
      expect(instant('2026-10-25 02:30:00', zone, original)).toBe(original);
    },
  );

  it('пересчитывает момент, когда управляющий изменил исходное время', () => {
    expect(instant('2026-10-25 03:30:00', zone, '2026-10-25T00:30:00Z')).toBe('2026-10-25T02:30:00.000Z');
  });
});
