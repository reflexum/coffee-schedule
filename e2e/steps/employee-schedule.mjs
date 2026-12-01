import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { day, employee, shift, shop } from './support.mjs';

async function openMobileSchedule(world, account) {
  await world.openAs(account, true);
  await world.page.getByRole('tab', { name: 'График кофейни' }).click();
}

function row(page, name) {
  return page.getByRole('tabpanel', { name: 'График кофейни' }).getByRole('listitem').filter({ hasText: name });
}

Given('Валерия работает бариста без закрепления за кофейней', async function () {
  this.valeria = await employee('Валерия Акимова', 'valeria-no-shop');
});

When('Валерия открывает график кофейни с телефона', async function () {
  await openMobileSchedule(this, this.valeria);
});

Then('приложение объясняет, что у неё пока нет закреплений', async function () {
  await expect(this.page.getByText('Вы пока не закреплены ни за одной кофейней.')).toBeVisible();
  await expect(this.page.getByRole('combobox', { name: 'Кофейня' })).toHaveCount(0);
});

Given('в кофейне «Фонарь» опубликованы ночная смена Романа и пересекающаяся смена Нины', async function () {
  const lantern = await shop('Фонарь');
  this.roman = await employee('Роман Ким', 'roman-night', lantern);
  this.nina = await employee('Нина Серова', 'nina-night', lantern);
  await shift(lantern, this.roman, 0, true, { startsAt: day(0) + 'T22:00:00Z', endsAt: day(1) + 'T02:00:00Z' });
  await shift(lantern, this.nina, 1, true, { startsAt: day(1) + 'T00:00:00Z', endsAt: day(1) + 'T06:00:00Z' });
});

When('Роман открывает график кофейни с телефона', async function () {
  await openMobileSchedule(this, this.roman);
});

Then('в понедельник видна его ночная смена', async function () {
  const night = row(this.page, this.roman.name);
  await expect(night).toContainText('22:00');
  await expect(night).toContainText('02:00');
  await expect(row(this.page, this.nina.name)).toHaveCount(0);
});

When('Роман переключается на вторник', async function () {
  await this.page.getByRole('button', { name: /^вторник,/i }).click();
});

Then('он видит обе смены и отметку о своей смене', async function () {
  await expect(row(this.page, this.roman.name)).toContainText('Вы');
  await expect(row(this.page, this.roman.name)).toContainText('02:00');
  await expect(row(this.page, this.nina.name)).toContainText('00:00 — 06:00');
});

When('Роман переходит на следующую неделю и возвращается', async function () {
  await this.page.getByRole('button', { name: 'Следующая неделя' }).click();
  await expect(this.page.getByText('В этот день опубликованных смен нет.')).toBeVisible();
  await this.page.getByRole('button', { name: 'Предыдущая неделя' }).click();
});

Then('во вторник снова видны обе смены', async function () {
  await expect(row(this.page, this.roman.name)).toBeVisible();
  await expect(row(this.page, this.nina.name)).toBeVisible();
});
