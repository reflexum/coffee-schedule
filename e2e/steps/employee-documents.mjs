import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { employee, manager, shop } from './support.mjs';

Given('бариста Анна Петрова закреплена за кофейней «Липа»', async function () {
  this.anna = await employee('Анна Петрова', 'anna-documents', await shop('Липа'));
});

When('управляющий указывает Анне срок медосмотра и аттестацию в команде «Липы»', async function () {
  await this.openAs(manager);
  const page = this.page;
  await page.getByRole('link', { name: 'Команда', exact: true }).click();
  await page.getByRole('button', { name: /^Липа\s/ }).click();
  await page.getByRole('button', { name: 'Действия с сотрудником Анна Петрова' }).click();
  await page.getByRole('menuitem', { name: 'Документы' }).click();
  const dialog = page.getByRole('dialog', { name: 'Документы · Анна Петрова' });
  await dialog.getByLabel('Медосмотр действителен до').fill('01.02.2020');
  await dialog.getByLabel('Уровень аттестации').fill('Бариста II');
  await dialog.getByRole('button', { name: 'Сохранить документы' }).click();
  await expect(page.getByText('Документы сохранены')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть команду' }).click();
});

Then('в планировании можно выбрать Анну с предупреждением о медосмотре', async function () {
  const page = this.page;
  await page.getByRole('link', { name: 'Планирование смен', exact: true }).click();
  await this.chooseShop('Липа');
  await page.getByRole('button', { name: 'Новая смена', exact: true }).click();
  const radio = page.getByRole('radio', { name: 'Анна Петрова', exact: true });
  await expect(radio).toHaveAccessibleDescription(/просрочен медосмотр/);
  await radio.check();
  await page.getByRole('button', { name: 'Создать смену', exact: true }).click();
  await expect(page.getByText(/На дату смены у сотрудника просрочен медосмотр/)).toBeVisible();
});

Then('Анна видит свои документы в профиле на телефоне', async function () {
  await this.openAs(this.anna, true);
  await this.page.getByRole('link', { name: /Мой профиль/ }).click();
  await expect(this.page.getByText('Медосмотр · Просрочен, действовал до 01.02.2020')).toBeVisible();
  await expect(this.page.getByText('Уровень аттестации · Бариста II')).toBeVisible();
});

When('Анна читает напоминание о медкнижке и заходит с компьютера', async function () {
  const page = this.page;
  await page.getByRole('link', { name: 'Уведомления, есть непрочитанные' }).click();
  const notice = page.getByRole('article').filter({ hasText: 'Медосмотр просрочен' });
  await expect(notice.getByText('Новое', { exact: true })).toBeVisible();
  await expect(notice).toContainText('01.02.2020');
  expect(await page.getByRole('main').evaluate(el => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await notice.getByRole('button', { name: 'Отметить прочитанным' }).click();
  await expect(page.getByRole('link', { name: 'Уведомления', exact: true })).toBeVisible();
  await this.openAs(this.anna);
});

Then('Анна видит прочитанное напоминание и переходит к своим документам', async function () {
  const page = this.page;
  await page.getByRole('link', { name: 'Уведомления', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Медосмотр просрочен' })).toBeVisible();
  await expect(page.getByText('Новое', { exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'Мои документы' }).click();
  await expect(page.getByRole('region', { name: 'Мои документы' })).toBeFocused();
});

When('управляющий продлевает медкнижку Анны из списка просроченных', async function () {
  await this.openAs(manager);
  const page = this.page;
  await page.getByRole('link', { name: /Уведомления/ }).click();
  await page.getByRole('link', { name: /Медкнижки команды/ }).click();
  await page.getByRole('button', { name: /Просрочены/ }).click();
  const roster = page.getByRole('list', { name: 'Медкнижки сотрудников' });
  await roster.getByRole('button', { name: /Анна Петрова/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Документы · Анна Петрова' });
  await dialog.getByLabel('Медосмотр действителен до').fill('01.02.2099');
  await dialog.getByRole('button', { name: 'Сохранить документы' }).click();
  await expect(page.getByText('Документы сохранены')).toBeVisible();
  await expect(roster.getByText('Анна Петрова')).toHaveCount(0);
});

Then('напоминание Анны исчезает', async function () {
  await this.openAs(this.anna, true);
  await this.page.getByRole('link', { name: 'Уведомления', exact: true }).click();
  await expect(this.page.getByText('Уведомлений пока нет.')).toBeVisible();
});
