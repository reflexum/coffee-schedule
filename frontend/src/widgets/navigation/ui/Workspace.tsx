import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ArrowLeftRight, Bell, CalendarDays, CalendarRange, ClipboardList, FileSpreadsheet, LogOut, UsersRound } from 'lucide-react';
import { ActionIcon, Indicator } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { unreadQuery } from '@/entities/notification';
import { pendingSwapsQuery } from '@/entities/shift-swap';
import { myProfileQuery, type Session } from '@/entities/session';
import { positionLabels } from '@/entities/workforce';
import { Brand, EmployeeAvatar } from '@/shared/ui';

const schedule = { path: '/schedule', text: 'Расписание', short: 'Расписание', icon: CalendarDays };
const preferences = { path: '/preferences', text: 'Мои пожелания', short: 'Пожелания', icon: ClipboardList };
const swaps = { path: '/swaps', text: 'Обмены', short: 'Обмены', icon: ArrowLeftRight };
const management = [
  { path: '/planner', text: 'Планирование смен', short: 'План', icon: CalendarRange },
  { path: '/team', text: 'Команда', short: 'Команда', icon: UsersRound },
];

interface Props { session: Session; logout: () => void; children: ReactNode }

export function Workspace({ session, logout, children }: Props) {
  const profile = useQuery(myProfileQuery(session.employeeId));
  const unread = useQuery(unreadQuery(session.employeeId));
  const pending = useQuery(pendingSwapsQuery(session.employeeId, session.position));
  const name = profile.data?.fullName ?? session.fullName;
  const leadership = session.position === 'Manager' || session.position === 'ShiftLead';
  const canViewTimesheet = profile.data?.canViewTimesheet ?? session.position === 'Manager';
  const managementLinks = leadership ? [...management] : [];
  if (session.position === 'Manager') managementLinks.splice(1, 0, { ...swaps, path: '/planner/swaps' });
  if (canViewTimesheet) managementLinks.push({ path: '/timesheet', text: 'Табель', short: 'Табель', icon: FileSpreadsheet });
  const myLinks = [leadership ? { ...schedule, short: 'Смены' } : schedule];
  if (session.position === 'Barista') myLinks.push(swaps);
  if (!leadership) myLinks.push(preferences);
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    mainRef.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [pathname]);

  const links = (items: typeof myLinks, compact = false) => items.map(({ path, text, short, icon: Icon }) => {
    const count = path.endsWith('/swaps') ? pending.data ?? 0 : 0;
    return <NavLink key={path} to={path} end aria-description={count > 0 ? `Ждут вашего решения — ${count}` : undefined}
      className={({ isActive }) => 'workspace-link' + (isActive ? ' selected' : '')}>
      <Icon size={19} strokeWidth={1.7} aria-hidden /><span>{compact ? short : text}</span>
      {count > 0 && <b className="pending-count" aria-hidden>{count > 99 ? '99+' : count}</b>}
    </NavLink>;
  });

  const hasUnread = unread.data === true;
  const inbox = <ActionIcon component={NavLink} to="/notifications" className="inbox-link" variant="subtle" color="forest"
    aria-label={hasUnread ? 'Уведомления, есть непрочитанные' : 'Уведомления'} title="Уведомления">
    <Indicator disabled={!hasUnread} size={8} offset={1} color="orange"><Bell size={18} /></Indicator>
  </ActionIcon>;
  const exit = <ActionIcon variant="subtle" color="gray" aria-label="Выйти из аккаунта" title="Выйти из аккаунта" onClick={logout}><LogOut size={18} /></ActionIcon>;
  const profileLink = <NavLink to="/profile" className="account-link" aria-label={'Мой профиль · ' + name}>
    <EmployeeAvatar name={name} photo={profile.data?.avatar} size={36} />
    <span className="account-caption"><b>{name}</b><small>{positionLabels[session.position]}</small></span>
  </NavLink>;
  return <div className="workspace">
    <aside className="workspace-side">
      <Brand />
      <nav aria-label="Разделы">
        {managementLinks.length > 0 && <><p className="nav-group">Управление</p>{links(managementLinks)}</>}
        <p className="nav-group">Моя работа</p>{links(myLinks)}
      </nav>
      <div className="profile">{profileLink}{inbox}{exit}</div>
    </aside>
    <header className="workspace-mobile-head"><Brand /><div className="mobile-account">{profileLink}{inbox}{exit}</div></header>
    <main ref={mainRef} className="workspace-main">{children}</main>
    <nav className="workspace-tabs" aria-label="Разделы приложения">{links([...managementLinks, ...myLinks], true)}</nav>
  </div>;
}
