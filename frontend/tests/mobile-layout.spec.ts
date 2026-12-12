import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2026-12-01T10:00:00Z'));
  await page.addInitScript(() => {
    sessionStorage.setItem('coffee-schedule.session', JSON.stringify({
      accessToken: 'layout-test', employeeId: 'manager', fullName: 'Марина', position: 'Manager',
    }));
  });
  const shop = {
    id: 'shore', name: 'Берег', address: 'Набережная, 8', timeZoneId: 'UTC',
    openingTime: '08:00:00', closingTime: '20:00:00', isActive: true,
  };
  const shifts = Array.from({ length: 8 }, (_, i) => ({
    id: 'shift-' + i, coffeeShopId: shop.id, coffeeShopName: shop.name,
    requiredPosition: 'Barista', assignedEmployeeId: 'employee-' + i, assignedEmployeeName: 'Бариста ' + i,
    startsAtUtc: '2026-12-01T08:00:00Z', endsAtUtc: '2026-12-01T14:00:00Z',
    status: 'Published', notes: null,
  }));
  await page.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    return route.fulfill({ json: path.endsWith('/shops') ? [shop] : path.endsWith('/shifts') ? shifts : [] });
  });
});

test('на узком экране подпись новой смены помещается, а поля начала и окончания одной ширины', async ({ page }) => {
  await page.setViewportSize({ width: 411, height: 823 });
  await page.goto('/#/planner');
  const newShift = page.getByRole('button', { name: 'Новая смена', exact: true });
  const label = newShift.getByText('Новая смена');
  await expect(label).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  expect(await label.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await newShift.tap();
  const dialog = page.getByRole('dialog', { name: 'Новая смена' });
  const start = dialog.getByRole('button', { name: 'Начало смены', exact: true });
  const end = dialog.getByRole('button', { name: 'Окончание смены', exact: true });
  await expect(start).toBeVisible();
  await expect(end).toBeVisible();
  const startWidth = await start.evaluate(el => el.clientWidth);
  const endWidth = await end.evaluate(el => el.clientWidth);
  expect(Math.abs(startWidth - endWidth)).toBeLessThanOrEqual(1);
});

test('нижняя навигация оставляет смену доступной для касания после прокрутки', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 480 });
  await page.goto('/#/planner');
  const shift = page.getByRole('button', { name: /^Бариста 5,/ });
  await expect(shift).toBeAttached();
  await shift.evaluate(el => el.scrollIntoView({ block: 'end', behavior: 'instant' }));
  expect(await shift.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  const top = await shift.evaluate(el => el.getBoundingClientRect().top);
  await shift.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть редактор смены' }).tap();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await shift.evaluate(el => el.getBoundingClientRect().top)).toBeCloseTo(top, 0);
});

test('в низком окне можно подтвердить дату выше системной панели и вернуться в смену', async ({ page, context }) => {
  await page.setViewportSize({ width: 640, height: 320 });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 28, bottom: 24 } });
  await page.goto('/#/planner');
  await page.getByRole('button', { name: 'Новая смена', exact: true }).tap();
  await page.getByRole('button', { name: 'Начало смены' }).tap();
  const confirm = page.getByRole('button', { name: 'Подтвердить дату и время' });
  await confirm.scrollIntoViewIfNeeded();
  expect(await confirm.evaluate(el => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(320 - 24);
  await confirm.tap({ timeout: 5000 });
  await expect(confirm).toBeHidden();
  await page.getByRole('button', { name: 'Окончание смены' }).tap();
  await expect(confirm).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(confirm).toBeHidden();
  await expect(page.getByRole('button', { name: 'Закрыть редактор смены' })).toBeVisible();
});

test('на ширине 320 пикселей шапка, дни недели и смены не выходят за границы экрана', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto('/#/planner');
  const day = page.getByRole('button', { name: /вторник, 1 декабря/i });
  await expect(day).toHaveAttribute('aria-pressed', 'true');
  await page.evaluate(() => document.fonts.ready);
  for (const element of [page.getByRole('banner'), page.getByRole('main'), page.getByRole('group', { name: 'Дни недели' })]) {
    expect(await element.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  }
  await page.getByRole('button', { name: /среда, 2 декабря/i }).tap();
  await expect(page.getByRole('button', { name: /^Бариста 5,/ })).toHaveCount(0);
  await day.tap();
  await expect(page.getByRole('button', { name: /^Бариста 5,/ })).toBeVisible();
});
