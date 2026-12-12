import { lazy, Suspense } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { createTheme, Loader, MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { DatesProvider, type CalendarAriaLabels } from '@mantine/dates';
import { LoginPage } from '@/pages/login';
import { Workspace } from '@/widgets/navigation';
import { getSession, setSession, useSession } from '@/entities/session';
import { ApiError, configureApiSession } from '@/shared/api';

const ManagerPage = lazy(() => import('@/pages/manager').then(m => ({ default: m.ManagerPage })));
const MySchedulePage = lazy(() => import('@/pages/my-schedule').then(m => ({ default: m.MySchedulePage })));
const SwapsPage = lazy(() => import('@/pages/swaps').then(m => ({ default: m.SwapsPage })));
const PreferencesPage = lazy(() => import('@/pages/preferences').then(m => ({ default: m.PreferencesPage })));
const NotificationsPage = lazy(() => import('@/pages/notifications').then(m => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('@/pages/profile').then(m => ({ default: m.ProfilePage })));
const TimesheetPage = lazy(() => import('@/pages/timesheet').then(m => ({ default: m.TimesheetPage })));
const TeamPage = lazy(() => import('@/pages/team').then(m => ({ default: m.TeamPage })));

const client = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 15_000, retry: (count, e) => count < 1 && !(e instanceof ApiError && e.status >= 400 && e.status < 500) },
    mutations: { retry: false },
  },
});

async function logout() {
  await setSession(null);
  client.clear();
}

configureApiSession(() => getSession()?.accessToken, token => {
  if (getSession()?.accessToken === token) void logout();
});

const theme = createTheme({
  fontFamily: "'Manrope Variable', system-ui, sans-serif",
  headings: { fontFamily: "'Manrope Variable', system-ui, sans-serif", fontWeight: '800' },
  primaryColor: 'forest',
  primaryShade: 7,
  defaultRadius: 'md',
  colors: {
    forest: ['#f0f8f2', '#deefe5', '#bddfcd', '#94c9ae', '#6bb392', '#499a77', '#2a7d5c', '#19583f', '#154833', '#103b2b'],
    gray: ['#faf9f6', '#f3f2ed', '#e9e8e1', '#ddddd4', '#c4c6bc', '#858982', '#686f68', '#4b544d', '#373e39', '#222b25'],
  },
  cursorType: 'pointer',
  components: {
    TimePicker: {
      defaultProps: {
        popoverProps: { middlewares: { shift: { crossAxis: true } } },
      },
    },
    Calendar: {
      defaultProps: {
        ariaLabels: {
          nextMonth: 'Следующий месяц', previousMonth: 'Предыдущий месяц',
          nextYear: 'Следующий год', previousYear: 'Предыдущий год',
          nextDecade: 'Следующее десятилетие', previousDecade: 'Предыдущее десятилетие',
          monthLevelControl: 'Выбрать месяц', yearLevelControl: 'Выбрать год',
        } satisfies CalendarAriaLabels,
      },
    },
  },
});

function WorkspaceRoutes() {
  const session = useSession();
  if (!session) return <LoginPage />;
  const canPlan = session.position === 'Manager' || session.position === 'ShiftLead';
  return <Workspace session={session} logout={logout}>
    <Suspense fallback={<Loader size="sm" aria-label="Загрузка раздела" />}>
      <Routes>
        <Route path="/notifications" element={<NotificationsPage session={session} />} />
        <Route path="/timesheet" element={<TimesheetPage />} />
        <Route path="/profile" element={<ProfilePage session={session} />} />
        <Route path="/schedule" element={<MySchedulePage canPlan={canPlan} />} />
        {session.position === 'Barista' && <Route path="/swaps" element={<SwapsPage session={session} />} />}
        {session.position === 'Manager' && <Route path="/planner/swaps" element={<SwapsPage session={session} />} />}
        {!canPlan && <Route path="/preferences" element={<PreferencesPage />} />}
        {canPlan && <>
          <Route path="/planner" element={<ManagerPage />} />
          <Route path="/team" element={<TeamPage />} />
        </>}
        <Route path="*" element={<Navigate replace to={canPlan ? '/planner' : '/schedule'} />} />
      </Routes>
    </Suspense>
  </Workspace>;
}

export function App() {
  return <MantineProvider theme={theme} forceColorScheme="light">
    <DatesProvider settings={{ locale: 'ru', firstDayOfWeek: 1 }}>
      <QueryClientProvider client={client}><HashRouter><WorkspaceRoutes /></HashRouter></QueryClientProvider>
    </DatesProvider>
  </MantineProvider>;
}
