import { expect, test, type Locator, type Page } from '@playwright/test';
import type { Position } from '@/entities/workforce';

async function openSchedule(page: Page, position: Position = 'Barista') {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00Z'));
  await page.addInitScript(role => sessionStorage.setItem('coffee-schedule.session', JSON.stringify({
    accessToken: 'layout', employeeId: 'me', fullName: 'Анна', position: role,
  })), position);
  const shops = [{ id: 'shore', name: 'Берег', timeZoneId: 'Europe/Moscow' },
    { id: 'park', name: 'Парк', timeZoneId: 'Europe/Moscow' }];
  const photo = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 16;
    return canvas.toDataURL('image/jpeg');
  });
  const night = { startsAtUtc: '2026-12-01T20:00:00Z', endsAtUtc: '2026-12-02T03:00:00Z',
    requiredPosition: 'Barista', assignedEmployeeName: 'Борис', assignedEmployeeId: 'boris',
    assignedEmployeeAvatar: photo, id: 'one' };
  const colleague = { ...night, id: 'two', assignedEmployeeId: 'sveta',
    assignedEmployeeName: 'Светлана Лукина', assignedEmployeeAvatar: null };
  await page.route('**/api/v1/**', route => {
    const { pathname, searchParams } = new URL(route.request().url());
    if (pathname === '/api/v1/shops') return route.fulfill({ json: shops.map(shop => ({
      ...shop, openingTime: '08:00:00', closingTime: '20:00:00', isActive: true,
    })) });
    if (pathname.endsWith('/preferences')) return route.fulfill({ json: [] });
    if (pathname.endsWith('/my/shops')) return route.fulfill({ json: shops });
    if (pathname.endsWith('/schedule/my')) return route.fulfill({ json: { shifts: [] } });
    if (pathname.endsWith('/shifts') && !searchParams.has('status')) {
      return route.fulfill({ json: [{ ...night, status: 'Draft' }, { ...colleague, status: 'Published' }] });
    }
    if (pathname.endsWith('/shifts') && searchParams.get('status') === 'Published') {
      return route.fulfill({ json: pathname.includes('/shore/') ? [night, colleague]
        : [{ ...night, assignedEmployeeId: 'me', assignedEmployeeName: 'Анна', assignedEmployeeAvatar: null }] });
    }
    return route.fulfill({ status: 404 });
  });
  await page.goto('/#/schedule');
  return photo;
}

async function expectEmployeeAvatars(boris: Locator, svetlana: Locator, photo: string) {
  const portrait = boris.locator('img');
  await expect(portrait).toBeVisible();
  await expect(portrait).toHaveAttribute('src', photo);
  await expect(portrait).toHaveJSProperty('naturalWidth', 16);
  expect(await portrait.evaluate(image => Math.max(image.clientWidth, image.clientHeight))).toBeLessThanOrEqual(32);
  await expect(svetlana.getByText('СЛ', { exact: true })).toBeVisible();
}

for (const [position, title] of [['Manager', 'управляющий'], ['ShiftLead', 'менеджер смены']] as const) {
  test(`${title} видит личное расписание и открывает график команды в планировании`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const photo = await openSchedule(page, position);
    await expect(page.getByRole('heading', { name: 'Мои смены' })).toBeVisible();
    await expect(page.getByText('На этой неделе смен нет')).toBeVisible();
    await expect(page.getByRole('tab', { name: 'График кофейни' })).toHaveCount(0);
    await page.getByRole('link', { name: 'План', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Планирование смен' })).toBeVisible();
    const board = page.getByRole('table', { name: 'Расписание по должностям' });
    await expectEmployeeAvatars(board.getByRole('button', { name: /^Борис,/ }),
      board.getByRole('button', { name: /^Светлана Лукина,/ }), photo);
  });
}

test('бариста выбирает точку и день на узком экране, включая ночную смену коллег', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 520 });
  const photo = await openSchedule(page);
  await page.getByRole('tab', { name: 'График кофейни' }).click();
  await expect(page.getByText('Борис', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: /среда, 2 декабря/i }).click();
  await expect(page.getByText('Светлана')).toBeVisible();
  await expectEmployeeAvatars(page.getByRole('listitem').filter({ hasText: 'Борис' }),
    page.getByRole('listitem').filter({ hasText: 'Светлана Лукина' }), photo);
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
  for (const [position, title] of [['Barista', 'бариста'], ['Trainee', 'стажёр']] as const) {
    test(`${title} видит в недельной таблице две параллельные смены и переход через полночь`, async ({ page }) => {
      const photo = await openSchedule(page, position);
      await page.getByRole('tab', { name: 'График кофейни' }).click();
      const table = page.getByRole('table', { name: 'График кофейни по должностям' });
      await expect(table.getByRole('columnheader')).toHaveCount(8);
      await expect(table.getByRole('rowheader', { name: 'Бариста' })).toBeVisible();
      await expect(table.getByText('Борис', { exact: true })).toHaveCount(2);
      await expect(table.getByText('Светлана')).toHaveCount(2);
      const tuesday = table.getByRole('row', { name: /Бариста/ }).getByRole('cell').nth(1);
      await expectEmployeeAvatars(tuesday.getByRole('listitem').filter({ hasText: 'Борис' }),
        tuesday.getByRole('listitem').filter({ hasText: 'Светлана Лукина' }), photo);
      await expect(page.getByRole('button', { name: /добавить смену/i })).toHaveCount(0);
    });
  }
});
