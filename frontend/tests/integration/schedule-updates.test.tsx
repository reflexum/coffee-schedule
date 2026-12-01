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

function openPage(page: ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 15_000 } } });
  const user = userEvent.setup();
  const { rerender } = render(page, {
    wrapper: ({ children }: { children: ReactNode }) => <MantineProvider env="test" forceColorScheme="light">
      <QueryClientProvider client={client}><MemoryRouter>{children}</MemoryRouter></QueryClientProvider>
    </MantineProvider>,
  });
  return { rerender, user };
}

it('после публикации своей смены управляющий сразу видит её в личном расписании', async () => {
  const draft = { id: 'draft', coffeeShopId: shop.id, startsAtUtc: '2026-12-01T08:00:00Z',
    endsAtUtc: '2026-12-01T14:00:00Z', requiredPosition: 'Barista', assignedEmployeeId: manager.employeeId,
    assignedEmployeeName: manager.fullName, status: 'Draft' };
  let published = false;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    const { pathname } = new URL(input, 'http://localhost');
    switch (pathname) {
      case '/api/v1/schedule/my': return Response.json({ shifts: published ? [{
        shiftId: draft.id, startsAtUtc: draft.startsAtUtc, endsAtUtc: draft.endsAtUtc, role: draft.requiredPosition,
        coffeeShopName: shop.name, coffeeShopAddress: shop.address, timeZoneId: shop.timeZoneId, coworkers: [],
      }] : [] });
      case '/api/v1/shops': return Response.json([shop]);
      case '/api/v1/shops/shore/preferences': return Response.json([]);
      case '/api/v1/shops/shore/shifts':
        return Response.json([{ ...draft, status: published ? 'Published' : 'Draft' }]);
      case '/api/v1/shops/shore/schedule/publish':
        expect(init?.method).toBe('POST');
        published = true;
        return Response.json({ publishedCount: 1 });
      default: throw new Error('Unexpected request: ' + input);
    }
  });

  const { user, rerender } = openPage(<MySchedulePage canPlan />);
  expect(await screen.findByText('На этой неделе смен нет')).toBeVisible();

  rerender(<ManagerPage />);
  await screen.findByText(manager.fullName);
  await user.click(screen.getByRole('button', { name: 'Опубликовать неделю' }));
  await user.click(await screen.findByRole('button', { name: 'Опубликовать' }));
  await screen.findByText('Опубликовано смен: 1');

  rerender(<MySchedulePage canPlan />);
  expect(await screen.findByRole('article')).toHaveTextContent(shop.name);
  expect(screen.getByText('08:00 — 14:00')).toBeVisible();
});

it('после закрепления бариста появляется в команде и может открыть график этой кофейни', async () => {
  const barista = { accessToken: 'test', employeeId: 'boris', fullName: 'Борис Петров', position: 'Barista' } as const;
  let assigned = false;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    switch (new URL(input, 'http://localhost').pathname) {
      case '/api/v1/schedule/my': return Response.json({ shifts: [] });
      case '/api/v1/schedule/my/shops': return Response.json(assigned ? [shop] : []);
      case '/api/v1/shops': return Response.json([shop]);
      case '/api/v1/shops/shore/shifts': return Response.json([]);
      case '/api/v1/employees': return Response.json([{ id: barista.employeeId, fullName: barista.fullName,
        email: 'boris@example.test', phone: '+70000000000', position: barista.position, isActive: true,
        accessibleCoffeeShopIds: assigned ? [shop.id] : [] }]);
      case '/api/v1/employees/boris/shops/shore':
        expect(init?.method).toBe('POST');
        assigned = true;
        return new Response(null, { status: 204 });
      default: throw new Error('Unexpected request: ' + input);
    }
  });

  const { user, rerender } = openPage(<TeamPage />);
  await user.click(await screen.findByRole('button', { name: /Берег/ }));
  expect(await screen.findByText('Здесь пока нет сотрудников')).toBeVisible();
  await user.click(await screen.findByRole('button', { name: 'Добавить' }));
  await user.click(await screen.findByRole('menuitem', { name: /Закрепить/ }));
  const dialog = await screen.findByRole('dialog', { name: /Закрепить сотрудника/ });
  await user.click(within(dialog).getByRole('combobox'));
  await user.click(await screen.findByRole('option', { name: barista.fullName }));
  await user.click(within(dialog).getByRole('button', { name: 'Закрепить' }));
  await screen.findByText('Сотрудник закреплён за кофейней');
  expect(await screen.findByText(barista.fullName)).toBeVisible();

  setSession(barista);
  rerender(<MySchedulePage canPlan={false} />);
  await user.click(screen.getByRole('tab', { name: 'График кофейни' }));
  expect(await screen.findByText('Берег')).toBeVisible();
});
