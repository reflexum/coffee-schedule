// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { MantineProvider } from '@mantine/core';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { MySchedulePage } from '@/pages/my-schedule';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it('повторно загружает личное расписание после сбоя и показывает смены выбранного дня', async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-01T10:00:00Z'));
  const fetchSchedule = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ detail: 'Попробуйте ещё раз' }, { status: 503 }))
    .mockResolvedValueOnce(Response.json({ shifts: [{
      shiftId: 'tuesday', coffeeShopName: 'Берег', coffeeShopAddress: 'Набережная, 8',
      timeZoneId: 'Asia/Yekaterinburg', startsAtUtc: '2026-12-01T03:00:00Z', endsAtUtc: '2026-12-01T09:00:00Z',
      role: 'Barista', notes: null, coworkers: [],
    }] }));
  vi.stubGlobal('fetch', fetchSchedule);
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } });
  const user = userEvent.setup();
  render(
    <MantineProvider forceColorScheme="light" env="test">
      <QueryClientProvider client={client}><MySchedulePage canPlan={false} /></QueryClientProvider>
    </MantineProvider>,
  );

  expect(await screen.findByRole('alert')).toHaveTextContent('Попробуйте ещё раз');
  await user.click(screen.getByRole('button', { name: 'Повторить' }));
  expect(await screen.findByText('Берег')).toBeInTheDocument();
  expect(screen.getByText('08:00 — 14:00')).toBeInTheDocument();
  expect(screen.getByText('6 ч по плану')).toBeInTheDocument();
  expect(fetchSchedule).toHaveBeenCalledTimes(2);
  expect(fetchSchedule.mock.calls[0][0]).toBe('http://localhost:5118/api/v1/schedule/my?from=2026-11-29T00%3A00%3A00Z&to=2026-12-08T00%3A00%3A00Z');

  await user.click(screen.getByRole('button', { name: /среда, 2 декабря/i }));
  expect(screen.getByText('В этот день смен нет')).toBeInTheDocument();
  expect(screen.queryByText('Берег')).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: /вторник, 1 декабря, 1 смена/i }));
  expect(screen.getByText('Берег')).toBeInTheDocument();
});
