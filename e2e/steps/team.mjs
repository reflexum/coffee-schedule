import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { account, manager, shop } from './support.mjs';

Given('в сети есть кофейня «Вокзал»', async function () {
  await shop('Вокзал');
});

When('управляющий добавляет кофейню «Площадь»', async function () {
  await this.openAs(manager);
  const page = this.page;
  await page.getByRole('link', { name: 'Команда', exact: true }).click();
  await page.getByRole('button', { name: 'Добавить кофейню' }).click();
  const form = page.getByRole('dialog', { name: 'Новая кофейня' });
  await form.getByRole('textbox', { name: 'Название' }).fill('Площадь');
  await form.getByRole('textbox', { name: 'Адрес' }).fill('Центральная площадь, 7');
  await form.getByRole('button', { name: 'Добавить кофейню' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Кофейня «Площадь» добавлена' })).toBeVisible();
});

When('оформляет Дарью бариста с основной кофейней «Площадь»', async function () {
  this.darya = account('darya-roster');
  const page = this.page;
  await page.getByRole('button', { name: 'Новый сотрудник', exact: true }).click();
  const form = page.getByRole('dialog', { name: 'Новый сотрудник', exact: true });
  await form.getByLabel('ФИО').fill('Дарья Орлова');
  await form.getByLabel('Почта').fill(this.darya.email);
  await form.getByLabel('Телефон').fill(this.darya.phone);
  await form.getByRole('combobox', { name: 'Основная кофейня' }).click();
  await page.getByRole('option', { name: 'Площадь', exact: true }).click();
  await form.locator('input[autocomplete="new-password"]').fill(this.darya.password);
  await form.getByRole('button', { name: 'Добавить сотрудника' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Сотрудник Дарья Орлова добавлен' })).toBeVisible();
});

Then('Дарья появляется в команде «Площади»', async function () {
  await this.page.getByRole('button', { name: /^Площадь\s/ }).click();
  const roster = this.page.getByRole('dialog', { name: 'Площадь' });
  await expect(roster.getByRole('listitem').filter({ hasText: 'Дарья Орлова' })).toContainText('Бариста');
});

When('управляющий закрепляет Дарью за «Вокзалом»', async function () {
  const page = this.page;
  await page.getByRole('button', { name: 'Действия с сотрудником Дарья Орлова' }).click();
  await page.getByRole('menuitem', { name: 'Закрепить за кофейней' }).click();
  const form = page.getByRole('dialog', { name: 'Закрепить за кофейней · Дарья Орлова' });
  await form.getByRole('combobox', { name: 'Кофейня', exact: true }).click();
  await page.getByRole('option', { name: 'Вокзал', exact: true }).click();
  await form.getByRole('button', { name: 'Закрепить', exact: true }).click();
  await expect(form).toBeHidden();
});

Then('в команде «Вокзала» у Дарьи указана основная кофейня «Площадь»', async function () {
  const page = this.page;
  await page.getByRole('button', { name: 'Закрыть команду' }).click();
  await page.getByRole('button', { name: /^Вокзал\s/ }).click();
  const roster = page.getByRole('dialog', { name: 'Вокзал' });
  await expect(roster.getByRole('listitem').filter({ hasText: 'Дарья Орлова' })).toContainText('Основная кофейня — Площадь');
});

When('Дарья входит со своим паролем на телефоне', async function () {
  await this.openAs(this.darya, true);
});

Then('в графике можно выбрать обе её кофейни', async function () {
  await this.page.getByRole('tab', { name: 'График кофейни' }).click();
  await this.chooseShop('Вокзал');
  await expect(this.page.getByRole('combobox', { name: 'Кофейня' })).toHaveValue('Вокзал');
  await this.chooseShop('Площадь');
  await expect(this.page.getByRole('combobox', { name: 'Кофейня' })).toHaveValue('Площадь');
});
