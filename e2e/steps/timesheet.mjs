import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import { apiOrigin, day, employee, manager, shift, shop } from './support.mjs';

Given('у Анны Петровой закрыта смена с переработкой в «Часовне»', async function () {
  this.reportShop = await shop('Часовня');
  const anna = await employee('Анна Петрова', 'anna-timesheet', this.reportShop);
  const worked = await shift(this.reportShop, anna, -14, true);
  await this.openAs(manager, true);
  const response = await this.page.request.put(apiOrigin + '/api/v1/shifts/' + worked.id + '/attendance', {
    headers: { Authorization: 'Bearer ' + this.token },
    data: { actualStartUtc: day(-14) + 'T08:12:00Z', actualEndUtc: day(-14) + 'T15:42:00Z', reason: 'Сверено с журналом кофейни' },
  });
  expect(response.status()).toBe(200);
});

When('управляющий открывает недельный табель «Часовни» на телефоне', async function () {
  await this.page.clock.setFixedTime(new Date(day(-14) + 'T12:00:00Z'));
  await this.page.getByRole('link', { name: 'Табель', exact: true }).click();
  await this.chooseShop(this.reportShop.name);
});

Then('табель показывает план, факт и опоздание Анны', async function () {
  await expect(this.page.getByText('Анна Петрова', { exact: true })).toBeVisible();
  for (const [label, value] of [['План, ч', '6'], ['Факт, ч', '7,5'], ['Переработка, ч', '1,5'], ['Опоздания', '1'], ['Опоздание, мин', '12']]) {
    const term = this.page.getByRole('term').filter({ hasText: label });
    await expect(term.locator(' + dd')).toHaveText(value);
  }
  expect(await this.page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
});

Then('управляющий скачивает CSV с теми же часами и опозданием', async function () {
  const downloaded = this.page.waitForEvent('download');
  await this.page.getByRole('button', { name: 'Скачать CSV' }).click();
  const file = await downloaded;
  expect(file.suggestedFilename()).toContain(this.reportShop.id);
  const csv = await readFile(await file.path(), 'utf8');
  expect(csv).toContain('"Анна Петрова",Бариста,6,7.5,1.5,0,0,1,12\r\n');
});
