import type { ReactNode } from 'react';
import { Coffee, Mail, Phone } from 'lucide-react';
import { EmployeeAvatar } from '@/shared/ui';
import { positionLabels, type Employee, type CoffeeShop } from '../model/workforce';
import css from './person.module.css';

type Person = Pick<Employee, 'fullName' | 'position' | 'avatar' | 'email' | 'phone'>;

export function PersonCard({ person, photoAction, nameAction }: {
  person: Person; photoAction?: ReactNode; nameAction?: ReactNode;
}) {
  return <div className={css.card}>
    <div className={css.identity}>
      <div className={css.portrait}>
        <EmployeeAvatar name={person.fullName} photo={person.avatar} size="var(--portrait-size)" />
        {photoAction}
      </div>
      <div className={css.bio}>
        <span>{positionLabels[person.position]}</span>
        <div className={css.name}><h2>{person.fullName}</h2>{nameAction}</div>
      </div>
    </div>
    <div className={css.contacts}>
      {person.phone && <a href={'tel:' + person.phone}>
        <Phone size={18} aria-hidden /><span><small>Телефон</small>{person.phone}</span>
      </a>}
      {person.email && <a href={'mailto:' + person.email}>
        <Mail size={18} aria-hidden /><span><small>Рабочая почта</small>{person.email}</span>
      </a>}
    </div>
  </div>;
}

type Workplace = Pick<CoffeeShop, 'id' | 'name' | 'address'>;

export function Workplaces({ shops, primaryId }: { shops: Workplace[]; primaryId: string | null }) {
  if (!shops.length) return <p className={css.empty}>Пока нет закреплений за кофейнями.</p>;
  const sorted = [...shops].sort((a, b) => Number(b.id === primaryId) - Number(a.id === primaryId)
    || a.name.localeCompare(b.name, 'ru'));
  return <ul className={css.shops}>
    {sorted.map(shop => <li key={shop.id}>
      <span className={css.coffee}><Coffee size={20} aria-hidden /></span>
      <div>
        <div className={css.shopName}><strong>{shop.name}</strong>{shop.id === primaryId && <small>Основная</small>}</div>
        <span className={css.address}>{shop.address}</span>
      </div>
    </li>)}
  </ul>;
}
