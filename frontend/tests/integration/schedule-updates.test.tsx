// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { type ReactNode } from 'react';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setSession } from '@/entities/session';
import { ManagerPage } from '@/pages/manager';
import { MySchedulePage } from '@/pages/my-schedule';
import { TeamPage } from '@/pages/team';

const shop = { id: 'shore', name: 'Берег', address: 'Набережная, 1', timeZoneId: 'UTC',
  openingTime: '08:00:00', closingTime: '20:00:00', isActive: true };
const manager = { accessToken: 'test', employeeId: 'manager', fullName: 'Мария Иванова', position: 'Manager' } as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
  setSession(manager);
});

afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

function openSchedule() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } });
  const user = userEvent.setup();
  const { rerender } = render(<MySchedulePage />, {
    wrapper: ({ children }: { children: ReactNode }) => <MantineProvider env="test" forceColorScheme="light">
      <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>
    </MantineProvider>,
  });
  const teamSchedule = () => user.click(screen.getByRole('tab', { name: 'График кофейни' }));
  return { rerender, user, teamSchedule };
}

it('сразу показывает опубликованную неделю при возврате из планировщика', async () => {
  const draft = { id: 'draft', coffeeShopId: shop.id, startsAtUtc: '2026-12-01T08:00:00Z',
    endsAtUtc: '2026-12-01T14:00:00Z', requiredPosition: 'Barista', assignedEmployeeId: 'boris',
    assignedEmployeeName: 'Борис Петров', status: 'Draft' };
  let published = false;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const { pathname, searchParams } = new URL(input, 'http://localhost');
    switch (pathname) {
      case '/api/v1/schedule/my': return Response.json({ shifts: [] });
      case '/api/v1/schedule/my/shops':
      case '/api/v1/shops': return Response.json([shop]);
      case '/api/v1/shops/shore/preferences': return Response.json([]);
      case '/api/v1/shops/shore/shifts':
        if (searchParams.get('status') === 'Published' && !published) return Response.json([]);
        return Response.json([{ ...draft, status: published ? 'Published' : 'Draft' }]);
      case '/api/v1/shops/shore/schedule/publish':
        expect(init?.method).toBe('POST');
        published = true;
        return Response.json({ publishedCount: 1 });
      default: throw new Error('Unexpected request: ' + input);
    }
  });

  const { user, rerender, teamSchedule } = openSchedule();
  await teamSchedule();
  expect(await screen.findByText('На этой неделе опубликованных смен нет.')).toBeVisible();

  rerender(<ManagerPage />);
  await screen.findByText('Борис Петров');
  await user.click(screen.getByRole('button', { name: 'Опубликовать неделю' }));
  await user.click(await screen.findByRole('button', { name: 'Опубликовать' }));
  await screen.findByText('Опубликовано смен: 1');

  rerender(<MySchedulePage />);
  await teamSchedule();
  expect(await screen.findByText('Борис Петров')).toBeVisible();
});

it('сразу показывает кофейню после закрепления из раздела команды', async () => {
  let assigned = false;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    switch (new URL(input, 'http://localhost').pathname) {
      case '/api/v1/schedule/my': return Response.json({ shifts: [] });
      case '/api/v1/schedule/my/shops': return Response.json(assigned ? [shop] : []);
      case '/api/v1/shops': return Response.json([shop]);
      case '/api/v1/shops/shore/shifts': return Response.json([]);
      case '/api/v1/employees': return Response.json([{ id: manager.employeeId, fullName: manager.fullName,
        email: 'manager@example.test', phone: '+70000000000', position: manager.position, isActive: true,
        accessibleCoffeeShopIds: assigned ? [shop.id] : [] }]);
      case '/api/v1/employees/manager/shops/shore':
        expect(init?.method).toBe('POST');
        assigned = true;
        return new Response(null, { status: 204 });
      default: throw new Error('Unexpected request: ' + input);
    }
  });

  const { user, rerender, teamSchedule } = openSchedule();
  await teamSchedule();
  expect(await screen.findByText('Вы пока не закреплены ни за одной кофейней.')).toBeVisible();

  rerender(<TeamPage />);
  await user.click(await screen.findByRole('button', { name: /Берег/ }));
  await user.click(await screen.findByRole('button', { name: 'Добавить' }));
  await user.click(await screen.findByRole('menuitem', { name: /Закрепить/ }));
  const dialog = await screen.findByRole('dialog', { name: /Закрепить сотрудника/ });
  await user.click(within(dialog).getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: manager.fullName }));
  await user.click(within(dialog).getByRole('button', { name: 'Закрепить' }));
  await screen.findByText('Сотрудник закреплён за кофейней');

  rerender(<MySchedulePage />);
  await teamSchedule();
  expect(await screen.findByText('Берег')).toBeVisible();
});
