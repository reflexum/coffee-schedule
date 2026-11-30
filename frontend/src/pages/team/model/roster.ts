import { positionLabels, type CoffeeShop, type Employee } from '@/entities/workforce';

export interface RosterGroup {
  id: string;
  name: string;
  shop?: CoffeeShop;
  people: Employee[];
}

const plurals = new Intl.PluralRules('ru');
const forms: Record<string, string> = { one: 'сотрудник', few: 'сотрудника', many: 'сотрудников' };
export function employeeCount(count: number) {
  return count + ' ' + (forms[plurals.select(count)] ?? 'сотрудников');
}

export function findEmployee(person: Employee, query: string) {
  return [person.fullName, positionLabels[person.position], person.email, person.phone]
    .some(field => field.toLocaleLowerCase('ru').includes(query));
}
