const plurals = new Intl.PluralRules('ru-RU');
const forms: Record<string, string> = { one: 'смена', few: 'смены', many: 'смен', other: 'смен' };

export function shiftCount(count: number) {
  return count + ' ' + forms[plurals.select(count)];
}
