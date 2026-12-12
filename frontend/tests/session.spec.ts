import { expect, test, type Page } from '@playwright/test';

const account = { accessToken: 'test-session', employeeId: 'me', fullName: 'Анна Волкова', position: 'Barista' };

test.beforeEach(async ({ context }) => {
  await context.route('**/api/v1/**', route => {
    const path = new URL(route.request().url()).pathname;
    if (path.endsWith('/auth/login')) return route.fulfill({ json: account });
    if (route.request().headers().authorization !== 'Bearer ' + account.accessToken) return route.fulfill({ status: 401 });
    if (path.endsWith('/profile/me')) return route.fulfill({ json: { ...account, avatar: null } });
    return route.fulfill({ contentType: 'application/json',
      json: path.endsWith('/schedule/my') ? { shifts: [] } : path.endsWith('/pending-count') ? 0 : false });
  });
});

async function login(page: Page, remember = true) {
  await page.goto('/');
  if (!remember) await page.getByLabel('Запомнить меня').uncheck();
  await page.getByLabel('Рабочая почта').fill('anna@example.org');
  await page.locator('input[autocomplete="current-password"]').fill('test-password');
  await page.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(page.getByText('На этой неделе смен нет')).toBeVisible();
}

test('после закрытия приложения вход сохраняется до явного выхода', async ({ context, page }) => {
  await login(page);
  await page.close();

  const reopened = await context.newPage();
  await reopened.goto('/');
  await expect(reopened.getByRole('heading', { level: 1 })).toHaveText('Расписание');
  await expect(reopened.getByText('На этой неделе смен нет')).toBeVisible();
  await reopened.getByRole('button', { name: 'Выйти из аккаунта' }).click();
  await reopened.reload();
  await expect(reopened.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});

test('выход сбрасывает сохранённый вход даже при ошибке удаления из хранилища', async ({ page }) => {
  await login(page);
  await page.evaluate(() => {
    Storage.prototype.removeItem = () => { throw new Error('Storage unavailable'); };
  });
  await page.getByRole('button', { name: 'Выйти из аккаунта' }).click();
  await expect(page.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});

test('при обрыве загрузки приложения повторный запуск сохраняет сеанс и не зацикливается', async ({ page }) => {
  await login(page);
  let failures = 0;
  await page.route('**/src/app/main.tsx*', route => {
    failures++;
    return route.abort('failed');
  });
  await page.reload();
  await expect(page.getByRole('alert')).toContainText('Не удалось загрузить приложение');
  expect(failures).toBe(2);
  await page.unroute('**/src/app/main.tsx*');
  await page.getByRole('button', { name: 'Загрузить снова' }).tap();
  await expect(page.getByText('На этой неделе смен нет')).toBeVisible();
});

test('без запоминания вход сохраняется только в текущей вкладке', async ({ context, page }) => {
  await login(page, false);
  await page.reload();
  await expect(page.getByText('На этой неделе смен нет')).toBeVisible();
  await page.close();
  const next = await context.newPage();
  await next.goto('/');
  await expect(next.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});

test('если сервер отклонил сессию, приложение забывает её во всех вкладках', async ({ context, page }) => {
  await login(page);
  const next = await context.newPage();
  await next.route('**/api/v1/profile/me', route => route.fulfill({ status: 401 }));
  await next.goto('/');
  await expect(next.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
  await next.unrouteAll();
  await next.reload();
  await expect(next.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});
