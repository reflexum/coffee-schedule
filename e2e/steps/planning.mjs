import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { apiOrigin, assignShop, employee, day, manager, preferredMonday, shift, shop } from './support.mjs';

Given('у Анны две кофейни, и она хочет выйти в понедельник в «Берег»', async function () {
  this.shore = await shop('Берег');
  this.mill = await shop('Мельница');
  this.outside = await shop('Порт');
  this.anna = await employee('Анна Волкова', 'anna', this.shore);
  await assignShop(this.anna, this.mill);
  await preferredMonday(this.anna);
});

Given('Дина занята в другой кофейне в это время', async function () {
  this.dina = await employee('Дина Петрова', 'dina', this.shore);
  await assignShop(this.dina, this.mill);
  await shift(this.mill, this.dina, 0, true);
});

Given('во вторник у Бориса опубликована смена в «Береге», а смена Егора пока в черновике', async function () {
  const boris = await employee('Борис Морозов', 'boris', this.shore);
  const egor = await employee('Егор Серов', 'egor', this.shore);
  await shift(this.shore, boris, 1, true);
  await shift(this.shore, egor, 1, false);
  const outsider = await employee('Илья Портов', 'ilya', this.outside);
  await shift(this.outside, outsider, 0, true);
});

When('управляющий открывает планирование новой смены в «Береге»', async function () {
  await this.open();
  await this.login(manager);
  await this.chooseShop('Берег');
  await this.page.getByRole('button', { name: 'Новая смена', exact: true }).click();
});

Then('видно пожелание Анны, а Дину нельзя выбрать', async function () {
  const people = this.page.getByRole('group', { name: 'Выбор сотрудника' });
  const anna = people.getByRole('radio', { name: this.anna.name });
  await expect(anna).toBeEnabled();
  await expect(anna).toHaveAccessibleDescription(/Хочет выйти.*Могу открыть кофейню/);
  const dina = people.getByRole('radio', { name: this.dina.name });
  await expect(dina).toBeDisabled();
  await expect(dina).toHaveAccessibleDescription(/Занят.*Мельница/);
});

When('управляющий назначает Анну и публикует только её смену', async function () {
  await this.page.getByRole('radio', { name: this.anna.name }).check();
  await this.page.getByRole('button', { name: 'Создать смену', exact: true }).click();
  await this.page.getByRole('button', { name: /^Анна Волкова,.*Черновик$/ }).click();
  await this.page.getByRole('button', { name: 'Опубликовать смену', exact: true }).click();
  await expect(this.page.getByRole('button', { name: /^Анна Волкова,.*Опубликована$/ })).toBeVisible();
});

When('Анна входит с телефона', async function () {
  await this.open(true);
  await this.login(this.anna);
});

Then('в личном расписании есть её смена в «Береге» с 08:00 до 14:00', async function () {
  const article = this.page.getByRole('article').filter({ hasText: 'Берег' });
  await expect(article).toContainText('08:00 — 14:00');
  await expect(this.page.getByText('1 смена за неделю')).toBeVisible();
});

When('Анна открывает график «Берега» на свой выходной во вторник', async function () {
  await this.page.getByRole('tab', { name: 'График кофейни' }).click();
  await this.chooseShop('Берег');
  await this.page.getByRole('button', { name: /^вторник,/i }).click();
});

Then('в графике видны должность и часы Бориса, а Егор скрыт', async function () {
  const row = this.page.getByRole('listitem').filter({ hasText: 'Борис Морозов' });
  await expect(row).toContainText('Бариста');
  await expect(row).toContainText('08:00 — 14:00');
  await expect(this.page.getByText('Егор Серов')).toHaveCount(0);
  expect(await this.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

When('Анна выбирает свою вторую кофейню и понедельник', async function () {
  await this.chooseShop('Мельница');
  await this.page.getByRole('button', { name: /^понедельник,/i }).click();
});

Then('она видит смену Дины и не получает график незакреплённой кофейни', async function () {
  await expect(this.page.getByRole('listitem').filter({ hasText: 'Дина Петрова' })).toContainText('08:00 — 14:00');
  const response = await this.page.request.get(apiOrigin + '/api/v1/shops/' + this.outside.id + '/shifts', {
    headers: { Authorization: 'Bearer ' + this.token },
    params: { from: day(0) + 'T00:00:00Z', to: day(7) + 'T00:00:00Z' },
  });
  expect(response.status()).toBe(403);
});

When('Анна открывает график «Берега» на компьютере', async function () {
  await this.open();
  await this.login(this.anna);
  await this.page.getByRole('tab', { name: 'График кофейни' }).click();
  await this.chooseShop('Берег');
});

Then('в недельной таблице по должностям видны смены Анны и Бориса', async function () {
  const table = this.page.getByRole('table', { name: 'График кофейни по должностям' });
  await expect(table.getByRole('columnheader')).toHaveCount(8);
  const row = table.getByRole('row').filter({ has: this.page.getByRole('rowheader', { name: 'Бариста' }) });
  await expect(row.getByRole('cell').nth(0)).toContainText('Анна Волкова');
  await expect(row.getByRole('cell').nth(1)).toContainText('Борис Морозов');
  await expect(table.getByText('Егор Серов')).toHaveCount(0);
});
