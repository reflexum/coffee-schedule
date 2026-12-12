// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { setSession } from '@/entities/session';
import { TeamPage } from '@/pages/team';

const expired = { medicalStatus: 'Expired', medicalReminder: 'Expired', medicalValidUntil: '2026-11-30', daysLeft: -1 };
const renewed = { medicalStatus: 'Valid', medicalReminder: null, medicalValidUntil: '2027-01-30', daysLeft: 60 };
const anna = {
  id: 'anna', fullName: 'Анна Волкова', position: 'Barista', isActive: true, phone: '+70000000000',
  email: 'anna@example.test', accessibleCoffeeShopIds: ['shore', 'garden'], primaryCoffeeShopId: 'shore',
};
const shop = { id: 'shore', name: 'Берег', address: 'Набережная, 1', timeZoneId: 'UTC',
  openingTime: '08:00:00', closingTime: '20:00:00', isActive: true };

beforeEach(() => {
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
  vi.stubGlobal('ResizeObserver', class { observe() {} unobserve() {} disconnect() {} });
});

afterEach(() => {
  cleanup();
  void setSession(null);
  vi.unstubAllGlobals();
});

function openTeam(position: 'Manager' | 'ShiftLead') {
  void setSession({ position, employeeId: 'me', accessToken: 'test', fullName: 'Ольга Синицына' });
  let medical: typeof expired | typeof renewed = expired;
  const save = vi.fn();
  const documents = () => ({ ...medical, certificationLevel: 'Бариста II', lastDocumentCheck: null });
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    switch (new URL(input, 'http://localhost').pathname) {
      case '/api/v1/shops': return Response.json([shop, { ...shop, id: 'garden', name: 'Сад' }]);
      case '/api/v1/employees': return Response.json([
        { ...anna, id: 'oleg', fullName: 'Олег Михайлов', isActive: false, medical: expired },
        { ...anna, id: 'vera', fullName: 'Вера Иванова', medical: {
          medicalStatus: 'Unknown', medicalValidUntil: null, medicalReminder: null, daysLeft: null,
        } },
        { ...anna, id: 'boris', fullName: 'Борис Петров', medical: {
          medicalStatus: 'Valid', medicalValidUntil: '2026-12-01', medicalReminder: 'Expiring', daysLeft: 0,
        } },
        { ...anna, medical },
      ]);
      case '/api/v1/employees/anna/documents':
        if (init?.method === 'PUT') {
          save(JSON.parse(String(init.body)));
          medical = renewed;
        }
        return Response.json(documents());
      default: throw new Error('Unexpected request: ' + input);
    }
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const user = userEvent.setup();
  render(<MantineProvider env="test" forceColorScheme="light">
    <QueryClientProvider client={client}><MemoryRouter initialEntries={['/team?view=medical']}>
      <TeamPage />
    </MemoryRouter></QueryClientProvider>
  </MantineProvider>);
  return { user, save };
}

it('управляющий видит по одному сроку на сотрудника сети и обновляет медкнижку из списка', async () => {
  const { user, save } = openTeam('Manager');
  const list = await screen.findByRole('list', { name: 'Медкнижки сотрудников' });
  expect(within(list).getAllByRole('listitem')).toHaveLength(3);
  expect(within(list).getAllByRole('listitem')[0]).toHaveTextContent(anna.fullName);
  expect(within(list).getByText(/Истекает сегодня/)).toBeVisible();
  expect(screen.getByRole('tab', { name: /Медкнижки/ })).toHaveTextContent('2');

  await user.click(screen.getByRole('button', { name: /Просрочены/ }));
  expect(within(list).getAllByRole('listitem')).toHaveLength(1);
  await user.click(within(list).getByRole('button', { name: /Анна Волкова/ }));
  const dialog = within(await screen.findByRole('dialog', { name: /Документы/ }));
  const date = await dialog.findByLabelText('Медосмотр действителен до');
  fireEvent.change(date, { target: { value: '31.02.2027' } });
  fireEvent.blur(date);
  expect(await dialog.findByText(/Укажите дату в формате/)).toBeVisible();
  expect(save).not.toHaveBeenCalled();

  fireEvent.change(date, { target: { value: '30.01.2027' } });
  await user.click(dialog.getByRole('button', { name: 'Сохранить документы' }));
  expect(await screen.findByText('Документы сохранены')).toBeVisible();
  expect(save).toHaveBeenCalledWith({ medicalValidUntil: '2027-01-30', certificationLevel: 'Бариста II', lastDocumentCheck: null });
  expect(await screen.findByText('Просроченных медкнижек нет')).toBeVisible();
  expect(screen.getByRole('tab', { name: /Медкнижки/ })).toHaveTextContent('1');
  await user.click(screen.getByRole('button', { name: 'Показать всех' }));
  expect(await screen.findByText('30.01.2027')).toBeVisible();
});

it('на сенсорном экране управляющий открывает документы из профиля и выбирает дату в системном календаре', async () => {
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: media === '(pointer: coarse)' }));
  const { user, save } = openTeam('Manager');
  await user.click(screen.getByRole('tab', { name: 'Кофейни' }));
  await user.click(await screen.findByRole('button', { name: /Берег/ }));
  await user.click(await screen.findByRole('button', { name: /Профиль · Анна Волкова/ }));
  await user.click(await screen.findByRole('button', { name: 'Открыть документы' }));
  const dialog = within(await screen.findByRole('dialog', { name: /Документы/ }));
  const date = await dialog.findByLabelText('Медосмотр действителен до');
  expect(date).toHaveAttribute('type', 'date');
  fireEvent.change(date, { target: { value: '2027-01-30' } });
  await user.click(dialog.getByRole('button', { name: 'Сохранить документы' }));
  expect(await screen.findByText('Документы сохранены')).toBeVisible();
  expect(save).toHaveBeenCalledWith(expect.objectContaining({ medicalValidUntil: '2027-01-30' }));
});

it('менеджер смены не видит сроки медкнижек по прямой ссылке, в списке и профиле сотрудника', async () => {
  const { user } = openTeam('ShiftLead');
  await user.click(await screen.findByRole('button', { name: /Берег/ }));
  expect(await screen.findByRole('button', { name: /Профиль · Анна Волкова/ })).toBeVisible();
  expect(screen.queryByRole('tab', { name: /Медкнижки/ })).toBeNull();
  expect(screen.queryByText(/Медкнижка|Просрочена|Истекает сегодня/)).toBeNull();
  await user.click(screen.getByRole('button', { name: /Профиль · Анна Волкова/ }));
  const profile = await screen.findByRole('dialog', { name: 'Профиль сотрудника' });
  expect(profile).not.toHaveTextContent(/Медкнижка|Открыть документы/);
});
