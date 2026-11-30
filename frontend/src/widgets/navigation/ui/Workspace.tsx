import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { CalendarDays, CalendarRange, ClipboardList, KeyRound, LogOut, UsersRound } from 'lucide-react';
import { ActionIcon } from '@mantine/core';
import { type Session } from '@/entities/session';
import { positionLabels } from '@/entities/workforce';
import { Brand } from '@/shared/ui';
import { ChangePasswordDialog } from '@/features/change-password';

const personal = [
  { path: '/schedule', text: 'Моё расписание', short: 'Мои смены', icon: CalendarDays },
  { path: '/preferences', text: 'Мои пожелания', short: 'Пожелания', icon: ClipboardList },
];
const management = [
  { path: '/planner', text: 'Планирование смен', short: 'План', icon: CalendarRange },
  { path: '/team', text: 'Команда', short: 'Команда', icon: UsersRound },
];

interface Props { session: Session; logout: () => void; children: ReactNode }

export function Workspace({ session, logout, children }: Props) {
  const [passwordOpened, setPasswordOpened] = useState(false);
  const leadership = session.position === 'Manager' || session.position === 'ShiftLead';
  const myLinks = leadership ? personal.filter(item => item.path === '/schedule') : personal;
  const { pathname } = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  const initials = session.fullName.trim().split(/\s+/).slice(0, 2).map(n => n.charAt(0)).join('');
  useLayoutEffect(() => {
    mainRef.current?.scrollTo(0, 0);
    window.scrollTo(0, 0);
  }, [pathname]);

  const links = (items: typeof personal, compact = false) => items.map(({ path, text, short, icon: Icon }) =>
    <NavLink key={path} to={path} className={({ isActive }) => 'workspace-link' + (isActive ? ' selected' : '')}>
      <Icon size={19} strokeWidth={1.7} aria-hidden /><span>{compact ? short : text}</span>
    </NavLink>);

  const exit = <ActionIcon variant="subtle" color="gray" aria-label="Выйти из аккаунта" title="Выйти из аккаунта" onClick={logout}><LogOut size={18} /></ActionIcon>;
  const password = <ActionIcon variant="subtle" color="gray" aria-label="Изменить мой пароль" title="Изменить мой пароль"
    onClick={() => setPasswordOpened(true)}><KeyRound size={17} /></ActionIcon>;
  return <div className="workspace">
    <aside className="workspace-side">
      <Brand />
      <nav aria-label="Разделы">
        {leadership && <><p className="nav-group">Управление</p>{links(management)}</>}
        <p className="nav-group">Моя работа</p>{links(myLinks)}
      </nav>
      <div className="profile"><span className="profile-initials">{initials}</span><div><b>{session.fullName}</b><small>{positionLabels[session.position]}</small></div>{password}{exit}</div>
    </aside>
    <header className="workspace-mobile-head"><Brand /><div className="mobile-account"><span>{session.fullName}</span>{password}{exit}</div></header>
    <main ref={mainRef} className="workspace-main">{children}</main>
    <nav className="workspace-tabs" aria-label="Разделы приложения">{links(leadership ? [...management, ...myLinks] : myLinks, true)}</nav>
    {passwordOpened && <ChangePasswordDialog employeeId={session.employeeId} fullName={session.fullName}
      onClose={() => setPasswordOpened(false)} />}
  </div>;
}
