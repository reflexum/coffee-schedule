// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setSession, type Session } from '@/entities/session';
import type { ShiftSwap } from '@/entities/shift-swap';
import { MySchedulePage } from '@/pages/my-schedule';
import { SwapsPage } from '@/pages/swaps';

const anna = { employeeId: 'anna', fullName: 'Анна Орлова', position: 'Barista', accessToken: 'session' } as const;
const boris = { employeeId: 'boris', fullName: 'Борис Петров', position: 'Barista', accessToken: 'session' } as const;
const offeredShift = {
  id: 'my', coffeeShopId: 'park', coffeeShopName: 'Парк', timeZoneId: 'Asia/Yekaterinburg',
  startsAtUtc: '2026-12-03T03:00:00Z', endsAtUtc: '2026-12-03T09:00:00Z',
  employeeId: anna.employeeId, employeeName: anna.fullName,
};
const targetShift = {
  id: 'target', coffeeShopId: 'shore', coffeeShopName: 'Берег', timeZoneId: 'Europe/Moscow',
  startsAtUtc: '2026-12-04T18:00:00Z', endsAtUtc: '2026-12-05T02:00:00Z',
  employeeId: boris.employeeId, employeeName: boris.fullName,
};
const swap: ShiftSwap = {
  id: 'request', createdAtUtc: '2026-12-01T10:00:00Z', status: 'PendingPeer', offeredShift, targetShift,
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(async () => {
  cleanup();
  await setSession(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function open(session: Session, path: string, respond: (url: URL, init: RequestInit) => unknown) {
  await setSession(session);
  vi.stubGlobal('fetch', async (input: string, init: RequestInit) => Response.json(respond(new URL(input), init)));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const user = userEvent.setup();
  render(<MantineProvider forceColorScheme="light" env="test">
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/schedule" element={<MySchedulePage canPlan={false} />} />
          <Route path="/swaps" element={<SwapsPage session={session} />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  </MantineProvider>);
  return user;
}

it('начинает обмен из своей будущей смены, сохраняет выбор и открывает исходящие после отправки', async () => {
  let payload: unknown;
  const user = await open(anna, '/schedule', ({ pathname, searchParams }, init) => {
    switch (pathname) {
      case '/api/v1/schedule/my': return { shifts: [{ ...offeredShift, shiftId: offeredShift.id, role: 'Barista', coworkers: [] }] };
      case '/api/v1/schedule/my/shops': return [{ id: 'shore', name: 'Берег', timeZoneId: targetShift.timeZoneId }];
      case '/api/v1/shops/shore/shifts': {
        const shift = { ...targetShift, assignedEmployeeId: boris.employeeId, assignedEmployeeName: boris.fullName,
          assignedEmployeePosition: 'Barista', requiredPosition: 'Barista' };
        return [shift, { ...shift, id: 'trainee', assignedEmployeePosition: 'Trainee' },
          { ...shift, id: 'past', startsAtUtc: '2026-11-30T10:00:00Z' }];
      }
      case '/api/v1/shifts/swaps/options':
        expect(searchParams.get('targetShiftId')).toBe('target');
        return [offeredShift];
      case '/api/v1/shifts/swaps':
        if (init.method === 'POST') {
          payload = JSON.parse(String(init.body));
          return swap;
        }
        return [swap];
    }
    throw new Error(pathname);
  });
  await user.click(await screen.findByRole('button', { name: 'Обменять смену' }));
  await user.click(await screen.findByRole('button', { name: /Предложить обмен/ }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Предложить обмен' }));
  expect(await dialog.findByRole('radio', { name: /08:00/ })).toBeChecked();
  expect(dialog.getByText('Берег')).toBeVisible();
  expect(dialog.getByText('Парк')).toBeVisible();
  await user.click(dialog.getByRole('button', { name: 'Отправить заявку' }));
  expect(await screen.findByText('Ждёт ответа коллеги')).toBeVisible();
  expect(screen.getByRole('tab', { name: 'Исходящие' })).toHaveAttribute('aria-selected', 'true');
  expect(payload).toEqual({ offeredShiftId: 'my', targetShiftId: 'target' });
});

it('показывает встречные смены с позиции адресата и отправляет его согласие управляющему', async () => {
  let request = swap;
  const user = await open(boris, '/swaps', ({ pathname }, init) => {
    if (pathname.endsWith('/peer-response')) {
      expect(init.method).toBe('PUT');
      expect(JSON.parse(String(init.body))).toEqual({ accept: true });
      request = { ...swap, status: 'PendingManager' };
      return request;
    }
    return [{ ...swap, id: 'old', status: 'Expired' }, request];
  });
  await screen.findByText('Ждёт вашего ответа');
  const card = screen.getAllByRole('article')[0];
  expect(card).toHaveTextContent(/Вы отдаёте.*21:00.*05:00.*5 дек.*Берег.*Вы берёте.*08:00.*Парк/);
  await user.click(within(card).getByRole('button', { name: 'Согласиться' }));
  expect(await screen.findByText('На согласовании')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Согласиться' })).toBeNull();
  expect(screen.getByText(/по прежнему графику/)).toBeVisible();
});

it('управляющий видит новые назначения и предупреждение о медосмотре, после одобрения обмен попадает в историю', async () => {
  const warning = 'На дату новой смены у сотрудника Анна Орлова просрочен медосмотр.';
  let request: ShiftSwap = { ...swap, status: 'PendingManager', warnings: [warning] };
  const user = await open({ ...anna, position: 'Manager', employeeId: 'manager' }, '/swaps', ({ pathname }, init) => {
    if (pathname.endsWith('/approve')) {
      expect(init.method).toBe('PUT');
      request = { ...swap, status: 'Approved' };
      return request;
    }
    return [request];
  });
  expect(await screen.findByRole('article')).toHaveTextContent(/Анна Орлова.*Берег.*Борис Петров.*Парк/);
  expect(screen.getByRole('alert')).toHaveTextContent(warning);
  await user.click(screen.getByRole('button', { name: 'Одобрить' }));
  expect(await screen.findByText(/Обмен одобрен/)).toBeVisible();
  await user.click(screen.getByRole('tab', { name: 'История' }));
  expect(await screen.findByText('Одобрена')).toBeVisible();
  expect(screen.queryByRole('alert')).toBeNull();
});

it('не подменяет недоступную встречную смену и при отмене возвращает в выбранную неделю', async () => {
  const nextWeek = { ...offeredShift, startsAtUtc: '2026-12-10T03:00:00Z', endsAtUtc: '2026-12-10T09:00:00Z' };
  const user = await open(anna, '/schedule', ({ pathname, searchParams }) => {
    switch (pathname) {
      case '/api/v1/schedule/my': return {
        shifts: [{ ...nextWeek, shiftId: 'future', role: 'Barista', coworkers: [] }],
      };
      case '/api/v1/schedule/my/shops': return [{ id: 'shore', name: 'Берег', timeZoneId: targetShift.timeZoneId }];
      case '/api/v1/shops/shore/shifts':
        expect(searchParams.get('from')).toBe('2026-12-06T21:00:00.000Z');
        return [{ ...targetShift, startsAtUtc: '2026-12-09T08:00:00Z', endsAtUtc: '2026-12-09T13:00:00Z',
          assignedEmployeeId: boris.employeeId, assignedEmployeeName: boris.fullName, assignedEmployeePosition: 'Barista',
          requiredPosition: 'Barista' }];
      case '/api/v1/shifts/swaps/options': return [offeredShift];
    }
    throw new Error(pathname);
  });
  await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));
  await user.click(await screen.findByRole('button', { name: 'Обменять смену' }));
  await user.click(await screen.findByRole('button', { name: /Предложить обмен/ }));
  const dialog = within(await screen.findByRole('dialog'));
  expect(await dialog.findByText(/Эту смену предложить нельзя/)).toBeVisible();
  expect(dialog.getByRole('button', { name: 'Отправить заявку' })).toBeDisabled();
  await user.click(dialog.getByRole('button', { name: 'Назад' }));
  await user.click(screen.getByRole('button', { name: 'Отменить выбор смены' }));
  expect(screen.getByRole('tab', { name: 'Мои смены' })).toHaveAttribute('aria-selected', 'true');
  expect(screen.getByRole('button', { name: /четверг, 10 декабря, 1 смена/i })).toBeVisible();
});
