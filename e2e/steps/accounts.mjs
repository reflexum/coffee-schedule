import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { account, apiOrigin, employee, shop } from './support.mjs';

Given('у Петра есть учётная запись бариста', async function () {
  this.petr = await employee('Пётр Ким', 'petr-login', await shop('Каштан'));
});

When('гость открывает планировщик по ссылке', async function () {
  await this.open();
  await this.page.goto('/#/planner');
});

Then('открывается форма входа', async function () {
  await expect(this.page.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});

When('Пётр вводит неверный пароль', async function () {
  const response = await this.submitLogin({ ...this.petr, password: this.newPassword });
  expect(response.status()).toBe(401);
});

Then('форма показывает ошибку входа', async function () {
  await expect(this.page.getByRole('alert')).toContainText('Неверный email или пароль');
  await expect(this.page.getByRole('button', { name: 'Войти', exact: true })).toBeVisible();
});

When('Пётр входит с верным паролем', async function () {
  await this.login(this.petr);
});

Then('он видит своё расписание, а API отклоняет доступ к команде', async function () {
  await expect(this.page.getByRole('heading', { name: 'Расписание', exact: true })).toBeVisible();
  await expect(this.page.getByRole('link', { name: 'Команда', exact: true })).toHaveCount(0);
  const response = await this.page.request.get(apiOrigin + '/api/v1/employees', {
    headers: { Authorization: 'Bearer ' + this.token },
  });
  expect(response.status()).toBe(403);
  await this.page.goto('/#/team');
  await expect(this.page).toHaveURL(/#\/schedule$/);
  await expect(this.page.getByRole('heading', { name: 'Расписание', exact: true })).toBeVisible();
});

When('Пётр обновляет страницу и выходит из аккаунта', async function () {
  await this.page.reload();
  await expect(this.page.getByRole('heading', { name: 'Расписание', exact: true })).toBeVisible();
  await this.page.getByRole('button', { name: 'Выйти из аккаунта' }).click();
});

Then('попытка открыть личное расписание снова требует входа', async function () {
  await this.page.goto('/#/schedule');
  await expect(this.page.getByRole('heading', { name: 'Вход в команду' })).toBeVisible();
});

When('в действующей сети гость заполняет форму первого запуска', async function () {
  await this.open();
  const second = account('duplicate-manager');
  const page = this.page;
  await page.getByRole('button', { name: 'Первый запуск сети?' }).click();
  await page.getByLabel('Имя и фамилия').fill('Новый управляющий');
  await page.getByLabel('Телефон').fill(second.phone);
  await page.getByLabel('Рабочая почта').fill(second.email);
  await page.locator('input[autocomplete="new-password"]').fill(second.password);
  const response = page.waitForResponse(r => r.url() === apiOrigin + '/api/v1/auth/bootstrap' && r.request().method() === 'POST');
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  this.bootstrapResponse = await response;
});

Then('создание второго управляющего через первый запуск отклоняется', async function () {
  expect(this.bootstrapResponse.status()).toBe(409);
  await expect(this.page.getByRole('alert')).toBeVisible();
  await expect(this.page.getByRole('heading', { name: 'Первый управляющий' })).toBeVisible();
});

Given('в кофейне «Рябина» есть менеджер смены и бариста', async function () {
  const rowan = await shop('Рябина');
  this.lead = await employee('Степан Ильин', 'stepan-lead', rowan, 'ShiftLead');
  this.staff = await employee('Лидия Тихая', 'lidiya-lead', rowan);
});

When('менеджер смены открывает команду «Рябины»', async function () {
  await this.openAs(this.lead);
  await this.page.getByRole('link', { name: 'Команда', exact: true }).click();
  await this.page.getByRole('button', { name: /^Рябина\s/ }).click();
});

Then('в составе видны сотрудники, а действия управляющего недоступны', async function () {
  const roster = this.page.getByRole('dialog', { name: 'Рябина' });
  await expect(roster.getByText(this.staff.name, { exact: true })).toBeVisible();
  await expect(roster.getByText(this.lead.name, { exact: true })).toBeVisible();
  await expect(roster.getByRole('button', { name: 'Добавить', exact: true })).toHaveCount(0);
  await roster.getByRole('button', { name: 'Профиль · ' + this.staff.name }).click();
  const profile = this.page.getByRole('dialog', { name: 'Профиль сотрудника' });
  await expect(profile.getByRole('link', { name: /Телефон/ })).toHaveAttribute('href', 'tel:' + this.staff.phone);
  await expect(profile.getByText('Медкнижка')).toHaveCount(0);
  await expect(profile.getByRole('button', { name: /документы|пароль|закрепить/i })).toHaveCount(0);
  await profile.getByRole('button', { name: 'Закрыть профиль' }).click();
  await roster.getByRole('button', { name: 'Закрыть команду' }).click();
  await expect(this.page.getByRole('button', { name: 'Добавить кофейню' })).toHaveCount(0);
  const response = await this.page.request.post(apiOrigin + '/api/v1/employees', {
    headers: { Authorization: 'Bearer ' + this.token }, data: {},
  });
  expect(response.status()).toBe(403);
});

When('менеджер смены назначает бариста на новую смену', async function () {
  await this.page.getByRole('link', { name: 'Планирование смен', exact: true }).click();
  await this.chooseShop('Рябина');
  await this.page.getByRole('button', { name: 'Новая смена', exact: true }).click();
  await this.page.getByRole('radio', { name: this.staff.name, exact: true }).check();
  await this.page.getByRole('button', { name: 'Создать смену', exact: true }).click();
});

Then('в планировщике появляется назначенный черновик', async function () {
  await expect(this.page.getByRole('button', { name: /^Лидия Тихая,.*Черновик$/ })).toBeVisible();
});
