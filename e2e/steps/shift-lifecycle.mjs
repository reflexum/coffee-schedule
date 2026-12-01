import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { assignShop, employee, manager, shift, shop } from './support.mjs';

function slot(page, name, status) {
  return page.getByRole('button', { name: `${name}, 08:00–14:00, Бариста, ${status}`, exact: true });
}

function candidate(page, employee) {
  return page.getByRole('radio', { name: employee.name, exact: true });
}

async function newShift(world, name) {
  await world.chooseShop(name);
  await world.page.getByRole('button', { name: 'Новая смена', exact: true }).click();
}

async function seePublishedShift(world, employee, shopName) {
  await world.openAs(employee);
  const article = world.page.getByRole('article').filter({ hasText: shopName });
  await expect(article).toContainText('08:00 — 14:00');
}

Given('Ксения работает в кофейне «Лаванда»', async function () {
  this.xenia = await employee('Ксения Белова', 'xenia-draft', await shop('Лаванда'));
});

When('управляющий сохраняет смену без назначения', async function () {
  await this.openAs(manager);
  await newShift(this, 'Лаванда');
  await this.page.getByRole('button', { name: 'Создать черновик', exact: true }).click();
  await expect(slot(this.page, 'Без назначения', 'Черновик')).toBeVisible();
});

Then('публикация недели требует назначить исполнителя', async function () {
  const page = this.page;
  await page.getByRole('button', { name: 'Опубликовать неделю' }).click();
  const dialog = page.getByRole('dialog', { name: 'Опубликовать неделю?' });
  await expect(dialog).toContainText('Осталось черновиков без исполнителя: 1');
  await expect(dialog.getByRole('button', { name: 'Опубликовать', exact: true })).toBeDisabled();
  await dialog.getByRole('button', { name: 'Закрыть', exact: true }).click();
  await expect(slot(page, 'Без назначения', 'Черновик')).toBeVisible();
});

When('управляющий назначает Ксению и публикует неделю', async function () {
  const page = this.page;
  await slot(page, 'Без назначения', 'Черновик').click();
  await candidate(page, this.xenia).check();
  await page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await expect(slot(page, this.xenia.name, 'Черновик')).toBeVisible();
  await page.getByRole('button', { name: 'Опубликовать неделю' }).click();
  await page.getByRole('dialog', { name: 'Опубликовать неделю?' }).getByRole('button', { name: 'Опубликовать', exact: true }).click();
  await expect(slot(page, this.xenia.name, 'Опубликована')).toBeVisible();
});

Then('опубликованная смена появляется в личном расписании Ксении', async function () {
  await seePublishedShift(this, this.xenia, 'Лаванда');
});

Given('у Никиты опубликована смена в кофейне «Клён», где также работает Алёна', async function () {
  const maple = await shop('Клён');
  this.nikita = await employee('Никита Рощин', 'nikita-reassign', maple);
  this.alyona = await employee('Алёна Миронова', 'alyona-reassign', maple);
  await shift(maple, this.nikita, 0, true);
});

When('управляющий переназначает опубликованную смену Алёне', async function () {
  await this.openAs(manager);
  await this.chooseShop('Клён');
  await slot(this.page, this.nikita.name, 'Опубликована').click();
  await candidate(this.page, this.alyona).check();
  await this.page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
});

Then('в планировщике смена Алёны остаётся опубликованной', async function () {
  await expect(slot(this.page, this.alyona.name, 'Опубликована')).toBeVisible();
  await expect(slot(this.page, this.nikita.name, 'Опубликована')).toHaveCount(0);
});

Then('Никита больше не видит смену в своём расписании, а Алёна видит её', async function () {
  await this.openAs(this.nikita);
  await expect(this.page.getByText('На этой неделе смен нет', { exact: true })).toBeVisible();
  await seePublishedShift(this, this.alyona, 'Клён');
});

Given('у Льва есть смена в «Маяке» и закрепление за «Соснами»', async function () {
  const lighthouse = await shop('Маяк');
  const pines = await shop('Сосны');
  this.lev = await employee('Лев Ветров', 'lev-cancel', lighthouse);
  await assignShop(this.lev, pines);
  await shift(lighthouse, this.lev, 0, true);
});

When('управляющий выбирает кандидатов на это же время в «Соснах»', async function () {
  await this.openAs(manager);
  await newShift(this, 'Сосны');
});

Then('Лев недоступен для выбора', async function () {
  await expect(candidate(this.page, this.lev)).toBeDisabled();
});

When('управляющий отменяет опубликованную смену Льва в «Маяке»', async function () {
  const page = this.page;
  await page.getByRole('button', { name: 'Закрыть редактор смены' }).click();
  await this.chooseShop('Маяк');
  await slot(page, this.lev.name, 'Опубликована').click();
  await page.getByRole('button', { name: 'Отменить смену', exact: true }).click();
  await page.getByRole('dialog', { name: 'Отменить эту смену?' }).getByRole('button', { name: 'Да, отменить' }).click();
  await expect(slot(page, this.lev.name, 'Отменена')).toBeVisible();
});

Then('Лев снова доступен для назначения в «Соснах»', async function () {
  await newShift(this, 'Сосны');
  await expect(candidate(this.page, this.lev)).toBeEnabled();
});

Then('отменённая смена пропадает из его личного расписания и графика кофейни', async function () {
  await this.openAs(this.lev, true);
  await expect(this.page.getByText('На этой неделе смен нет', { exact: true })).toBeVisible();
  await this.page.getByRole('tab', { name: 'График кофейни' }).click();
  await this.chooseShop('Маяк');
  await expect(this.page.getByText('В этот день опубликованных смен нет.')).toBeVisible();
});
