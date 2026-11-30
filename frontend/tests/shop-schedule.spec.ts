import { expect, test, type Page } from '@playwright/test';

async function openSchedule(page: Page) {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00Z'));
  await page.addInitScript(() => sessionStorage.setItem('coffee-schedule.session', JSON.stringify({
    accessToken: 'layout', employeeId: 'me', fullName: 'Анна', position: 'Barista',
  })));
  const shops = [{ id: 'shore', name: 'Берег', timeZoneId: 'Europe/Moscow' },
    { id: 'park', name: 'Парк', timeZoneId: 'Europe/Moscow' }];
  const night = { startsAtUtc: '2026-12-01T20:00:00Z', endsAtUtc: '2026-12-02T03:00:00Z',
    requiredPosition: 'Barista', assignedEmployeeName: 'Борис', assignedEmployeeId: 'boris', id: 'one' };
  await page.route('**/api/v1/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname.endsWith('/my/shops')) return route.fulfill({ json: shops });
    if (pathname.endsWith('/schedule/my')) return route.fulfill({ json: { shifts: [] } });
    if (pathname.endsWith('/shifts') && searchParams.get('status') === 'Published') {
      return route.fulfill({ json: pathname.includes('/shore/') ? [night,
        { ...night, id: 'two', assignedEmployeeName: 'Светлана', assignedEmployeeId: 'sveta' },
      ] : [{ ...night, assignedEmployeeId: 'me', assignedEmployeeName: 'Анна' }] });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/#/schedule');
  await page.getByRole('tab', { name: 'График кофейни' }).click();
}

test('бариста выбирает точку и день на узком экране, включая ночную смену коллег', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 520 });
  await openSchedule(page);
  await expect(page.getByText('Борис', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /среда, 2 декабря/i }).click();
  await expect(page.getByText('Светлана')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
  await page.getByRole('button', { name: /четверг, 3 декабря/i }).click();
  await expect(page.getByText('В этот день опубликованных смен нет.')).toBeVisible();
  await page.getByRole('button', { name: 'Сегодня' }).click();
  await page.getByRole('combobox', { name: 'Кофейня', exact: true }).click();
  await page.getByRole('option', { name: 'Парк' }).click();
  await expect(page.getByText('· Вы')).toBeVisible();
  await expect(page.getByText('Борис', { exact: true })).toHaveCount(0);
});

test.describe('большой экран', () => {
  test.use({ isMobile: false, hasTouch: false, viewport: { width: 1440, height: 900 } });
  test('таблица всей недели показывает две параллельные смены и переход через полночь', async ({ page }) => {
    await openSchedule(page);
    const table = page.getByRole('table', { name: 'График кофейни по должностям' });
    await expect(table.getByRole('columnheader')).toHaveCount(8);
    await expect(table.getByRole('rowheader', { name: 'Бариста' })).toBeVisible();
    await expect(table.getByText('Борис', { exact: true })).toHaveCount(2);
    await expect(table.getByText('Светлана')).toHaveCount(2);
    await expect(page.getByRole('button', { name: /добавить смену/i })).toHaveCount(0);
  });
});
