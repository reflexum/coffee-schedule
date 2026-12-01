import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { employee, shift, shop } from './support.mjs';

Given('у Анны Петровой опубликована смена в «Шиповнике», а её коллеге смену ещё планируют', async function () {
  const place = await shop('Шиповник');
  this.anna = await employee('Анна Петрова', 'anna-inbox', place);
  this.colleague = await employee('Юлия Дубова', 'julia-inbox', place);
  await shift(place, this.anna, 1, true);
  await shift(place, this.colleague, 2, false);
});

When('Анна открывает уведомления на телефоне', async function () {
  await this.openAs(this.anna, true);
  await this.page.getByRole('link', { name: 'Уведомления, есть непрочитанные' }).click();
});

Then('она видит непрочитанное уведомление о своей смене в «Шиповнике»', async function () {
  const notice = this.page.getByRole('article');
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText('Вам назначена смена');
  await expect(notice).toContainText('Шиповник · Бариста');
  await expect(notice).toContainText('08:00');
  await expect(notice).toContainText('14:00');
  await expect(notice.getByText('Новое', { exact: true })).toBeVisible();
  expect(await this.page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});

When('Анна отмечает уведомление прочитанным и открывает кабинет на компьютере', async function () {
  const read = this.page.getByRole('button', { name: 'Отметить прочитанным' });
  await read.click();
  await expect(read).toBeHidden();
  await this.openAs(this.anna);
  await this.page.getByRole('link', { name: 'Уведомления', exact: true }).click();
});

Then('уведомление Анны сохраняется прочитанным', async function () {
  await expect(this.page.getByRole('article')).toContainText('Вам назначена смена');
  await expect(this.page.getByRole('button', { name: 'Отметить прочитанным' })).toHaveCount(0);
  await expect(this.page.getByText('Новое', { exact: true })).toHaveCount(0);
});

Then('коллега Анны видит пустой список уведомлений', async function () {
  await this.openAs(this.colleague);
  await this.page.getByRole('link', { name: 'Уведомления', exact: true }).click();
  await expect(this.page.getByText('Уведомлений пока нет.')).toBeVisible();
});

Then('обе участницы получают личное уведомление о новой смене после обмена', async function () {
  for (const [barista, newShop] of [[this.yana, 'Кедр'], [this.kira, 'Верба']]) {
    await this.openAs(barista, barista === this.yana);
    await this.page.getByRole('link', { name: 'Уведомления, есть непрочитанные' }).click();
    const exchange = this.page.getByRole('article').filter({ hasText: 'Обмен одобрен' });
    await expect(exchange).toHaveCount(1);
    await expect(exchange).toContainText(newShop + ' · Бариста');
  }
});
