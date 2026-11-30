import { expect, test } from '@playwright/test';

test('управляющий загружает фото с телефона и видит его при выборе исполнителя', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 640 });
  const employee = { employeeId: 'marina', fullName: 'Марина Александрова-Волкова', position: 'Manager' };
  const shop = { id: 'shore', name: 'Берег', address: 'Набережная, 8', timeZoneId: 'UTC',
    openingTime: '08:00:00', closingTime: '20:00:00', isActive: true };
  await page.addInitScript(person => {
    sessionStorage.setItem('coffee-schedule.session', JSON.stringify({ ...person, accessToken: 'layout-test' }));
  }, employee);
  let photo: string | null = null;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path === '/api/v1/profile/me/avatar' && route.request().method() === 'PUT') {
      const { image } = route.request().postDataJSON();
      expect(typeof image).toBe('string');
      expect(Buffer.from(image, 'base64').subarray(0, 2).toString('hex')).toBe('ffd8');
      photo = 'data:image/jpeg;base64,' + image;
      return route.fulfill({ json: { ...employee, avatar: photo } });
    }
    if (path === '/api/v1/profile/me') return route.fulfill({ json: { ...employee, avatar: photo } });
    if (path.endsWith('/shops')) return route.fulfill({ json: [shop] });
    if (path.endsWith('/assignment-candidates')) return route.fulfill({ json: [
      { ...employee, avatar: photo, busyShifts: [], preferences: [] },
      { employeeId: 'anna', fullName: 'Анна Волкова', position: 'Barista', avatar: null, preferences: [],
        busyShifts: [{ coffeeShopName: 'Берег', startsAtUtc: '2026-12-01T08:00:00Z', endsAtUtc: '2026-12-01T14:00:00Z' }] },
    ] });
    return route.fulfill({ json: [] });
  });

  await page.goto('/#/planner');
  await page.getByRole('link', { name: /Мой профиль/ }).tap();
  const file = page.getByLabel('Файл фотографии');
  await expect(file).toBeAttached({ timeout: 5000 });
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 600;
    canvas.height = 400;
    const context = canvas.getContext('2d')!;
    context.fillStyle = 'green';
    context.fillRect(0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/png').split(',')[1];
  });
  await file.setInputFiles({ name: 'marina.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  await expect(page.getByText('Фото сохранено')).toBeVisible();
  expect(photo).toBeTruthy();
  await expect(page.getByRole('main').locator('img')).toHaveAttribute('src', photo!);
  await file.setInputFiles({ name: 'damaged.png', mimeType: 'image/png', buffer: Buffer.from('broken') });
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('main').locator('img')).toHaveAttribute('src', photo!);

  await page.getByRole('link', { name: 'План', exact: true }).tap();
  await page.getByRole('button', { name: 'Новая смена', exact: true }).tap();
  const people = page.getByRole('group', { name: 'Выбор сотрудника' });
  await expect(people.locator('img')).toHaveCount(1);
  await expect(people.locator('img')).toHaveAttribute('src', photo!);
  await expect(people.getByText('АВ', { exact: true })).toBeVisible();
  await expect(people.getByRole('radio', { name: 'Анна Волкова' })).toBeDisabled();
  await people.getByRole('radio', { name: employee.fullName }).check();
  await expect(people.getByRole('radio', { name: employee.fullName })).toBeChecked();
  expect(await people.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
});
