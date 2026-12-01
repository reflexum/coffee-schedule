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
