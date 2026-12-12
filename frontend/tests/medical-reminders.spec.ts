import { expect, test } from '@playwright/test';

test('на телефоне последний день медосмотра включён, уведомление ведёт к документам и учитывает продление', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  const employee = { employeeId: 'alina', fullName: 'Алина Константинова-Смирнова', position: 'Barista', accessToken: 'layout' };
  await page.addInitScript(person => sessionStorage.setItem('coffee-schedule.session', JSON.stringify(person)), employee);
  const reminder = { kind: 'Expiring', medicalValidUntil: '2026-12-01', daysLeft: 0, readAtUtc: null };
  let renewed = false;
  await page.route('**/api/v1/**', async route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/notifications/my/medical/read')) {
      expect(route.request().method()).toBe('PUT');
      expect(route.request().postDataJSON()).toEqual({ kind: 'Expiring', medicalValidUntil: reminder.medicalValidUntil });
      renewed = true;
      return route.fulfill({ status: 409, json: { detail: 'Срок медосмотра изменился.' } });
    }
    if (path.endsWith('/notifications/my/unread')) return route.fulfill({ contentType: 'application/json', json: !renewed });
    if (path.endsWith('/notifications/my')) return route.fulfill({ json: { items: [], medicalReminder: renewed ? null : reminder } });
    if (path.endsWith('/profile/me')) return route.fulfill({ json: {
      ...employee, phone: '+79000000000', email: 'alina.konstantinova-smirnova@example.com',
      documents: { medicalValidUntil: reminder.medicalValidUntil, daysLeft: 0, medicalStatus: 'Valid', medicalReminder: 'Expiring' },
      shops: [{ id: 'shore', name: 'Берег', address: 'Набережная, 8' }], primaryCoffeeShopId: 'shore',
    } });
    if (path.endsWith('/pending-count')) return route.fulfill({ json: 1 });
    return route.fulfill({ status: 404 });
  });

  await page.goto('/#/notifications');
  const main = page.getByRole('main');
  await expect(page.getByRole('heading', { name: /Срок медосмотра истекает сегодня/ })).toBeVisible();
  await expect(main.getByRole('link', { name: /Обмены сменами/ })).toHaveAttribute('href', '#/swaps');
  await page.getByRole('link', { name: 'Мои документы' }).tap();
  const documents = page.getByRole('region', { name: 'Мои документы' });
  await expect(documents).toBeFocused();
  await expect(documents).toBeInViewport();
  await expect(documents).toContainText('истекает сегодня');
  await expect(documents).toContainText('Действителен до 01.12.2026');
  await page.evaluate(() => document.fonts.ready);
  expect(await main.evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await page.getByRole('link', { name: 'Уведомления, есть непрочитанные' }).tap();
  await page.getByRole('button', { name: 'Отметить прочитанным' }).tap();
  await expect(page.getByRole('alert')).toContainText('Срок медосмотра изменился');
  await expect(main.getByRole('article')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Уведомления', exact: true })).toBeVisible();
});
