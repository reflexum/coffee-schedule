import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { employee, manager, shift, shop } from './support.mjs';

async function openToday(world, user, mobile = false) {
  await world.open(mobile);
  await world.page.clock.setFixedTime(new Date());
  await world.login(user);
}

Given('у Анны Петровой сейчас идёт смена в кофейне «Атлас»', async function () {
  const cafe = await shop('Атлас');
  this.anna = await employee('Анна Петрова', 'anna-attendance', cafe);
  const now = new Date();
  this.startsAt = new Date(now.getTime() - 15 * 60_000);
  await shift(cafe, this.anna, 0, true, { startsAt: this.startsAt.toISOString(), endsAt: new Date(now.getTime() + 4 * 3_600_000).toISOString() });
});

When('Анна отмечает приход и уход с телефона', async function () {
  await openToday(this, this.anna, true);
  await this.page.getByRole('button', { name: 'Отметить приход' }).click();
  await this.page.getByRole('button', { name: 'Отметить уход' }).click();
});

Then('Анна видит фактические отметки и опоздание в личном расписании', async function () {
  const row = this.page.getByRole('article').filter({ hasText: 'Атлас' });
  await expect(row.getByText(/^Уход ·/)).toBeVisible();
  await expect(row.getByText(/^Опоздание · 15 мин/)).toBeVisible();
  await expect(row.getByRole('button', { name: /Отметить/ })).toHaveCount(0);
});

When('управляющий открывает историю смены Анны в «Атласе»', async function () {
  await openToday(this, manager);
  await this.chooseShop('Атлас');
  await this.page.getByRole('button', { name: /Анна Петрова,.*Опубликована/ }).first().click();
  await this.page.getByText('История смены', { exact: true }).click();
});

Then('в истории видны публикация управляющим и обе отметки Анны', async function () {
  const history = this.page.locator('details').filter({ hasText: 'История смены' });
  await expect(history.getByText('Смена опубликована', { exact: true })).toBeVisible();
  await expect(history.getByText('Отмечен приход', { exact: true })).toBeVisible();
  await expect(history.getByText('Отмечен уход', { exact: true })).toBeVisible();
  await expect(history.getByText(/· Анна Петрова$/).first()).toBeVisible();
});

When('управляющий исправляет приход по журналу открытия', async function () {
  await this.page.getByRole('button', { name: 'Исправить отметки' }).click();
  await this.page.getByRole('button', { name: 'Подставить плановое начало' }).click();
  await this.page.getByLabel('Причина корректировки').fill('Приход проверен по журналу открытия');
  await this.page.getByRole('button', { name: 'Сохранить отметки' }).click();
  await expect(this.page.getByText('Отметки смены исправлены', { exact: true })).toBeVisible();
});

Then('история содержит причину исправления, а Анна видит пересчитанное время', async function () {
  await this.page.getByRole('button', { name: /Анна Петрова,.*Опубликована/ }).first().click();
  await this.page.getByText('История смены', { exact: true }).click();
  await expect(this.page.getByText('Причина · Приход проверен по журналу открытия')).toBeVisible();
  await openToday(this, this.anna, true);
  const row = this.page.getByRole('article').filter({ hasText: 'Атлас' });
  await expect(row.getByText(/^Приход ·/)).toBeVisible();
  await expect(row.getByText(/^Уход ·/)).toBeVisible();
  await expect(row.getByText(/^Опоздание ·/)).toHaveCount(0);
});

Given('у Анны Петровой есть черновик в «Ирисе», и Марина свободна в это время', async function () {
  const cafe = await shop('Ирис');
  const anna = await employee('Анна Петрова', 'anna-history', cafe);
  await employee('Марина Соколова', 'marina-history', cafe);
  await shift(cafe, anna, 0, false);
});

When('управляющий назначает Марину на смену Анны и отменяет эту смену', async function () {
  await this.openAs(manager);
  await this.chooseShop('Ирис');
  await this.page.getByRole('button', { name: /Анна Петрова,.*Черновик/ }).click();
  await this.page.getByRole('radio', { name: 'Марина Соколова', exact: true }).check();
  await this.page.getByRole('button', { name: 'Сохранить изменения', exact: true }).click();
  await this.page.getByRole('button', { name: /Марина Соколова,.*Черновик/ }).click();
  await this.page.getByRole('button', { name: 'Отменить смену', exact: true }).click();
  await this.page.getByRole('button', { name: 'Да, отменить', exact: true }).click();
});

Then('история отменённой смены показывает обе фамилии и последовательность действий', async function () {
  await this.page.getByRole('button', { name: /Марина Соколова,.*Отменена/ }).click();
  await this.page.getByText('История смены', { exact: true }).click();
  const history = this.page.locator('details').filter({ hasText: 'История смены' });
  await expect(history.getByText('Смена создана', { exact: true })).toBeVisible();
  await expect(history.getByText('Исполнитель · Анна Петрова → Марина Соколова')).toBeVisible();
  await expect(history.getByText('Смена отменена', { exact: true })).toBeVisible();
});
