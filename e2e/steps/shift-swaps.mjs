import { Given, Then, When } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { assignShop, employee, manager, shift, shop } from './support.mjs';

Given('у Яны опубликована смена в «Вербе», а у Киры в «Кедре», и обе работают в этих кофейнях', async function () {
  const willow = await shop('Верба');
  const cedar = await shop('Кедр');
  this.yana = await employee('Яна Гусева', 'yana-swap', willow);
  this.kira = await employee('Кира Титова', 'kira-swap', cedar);
  await assignShop(this.yana, cedar);
  await assignShop(this.kira, willow);
  await shift(willow, this.yana, 1, true);
  await shift(cedar, this.kira, 3, true);
});

When('Яна с телефона предлагает Кире обмен в графике «Кедра»', async function () {
  await this.openAs(this.yana, true);
  const page = this.page;
  await page.getByRole('tab', { name: 'График кофейни' }).click();
  await this.chooseShop('Кедр');
  await page.getByRole('button', { name: /^четверг,/i }).click();
  await page.getByRole('listitem').filter({ hasText: this.kira.name })
    .getByRole('button', { name: /Предложить обмен/ }).click();
  const dialog = page.getByRole('dialog', { name: 'Предложить обмен' });
  await expect(dialog.getByText('Верба', { exact: true })).toBeVisible();
  await dialog.getByRole('radio', { name: /08:00/ }).check();
  await dialog.getByRole('button', { name: 'Отправить заявку' }).click();
});

Then('в исходящих заявках Яны обмен ждёт ответа коллеги', async function () {
  await expect(this.page.getByRole('tab', { name: 'Исходящие' })).toHaveAttribute('aria-selected', 'true');
  await expect(this.page.getByText('Ждёт ответа коллеги', { exact: true })).toBeVisible();
  await expect(this.page.getByText(this.kira.name, { exact: true })).toBeVisible();
});

When('Кира принимает предложение Яны', async function () {
  await this.openAs(this.kira);
  const swaps = this.page.getByRole('link', { name: 'Обмены', exact: true });
  await expect(swaps).toHaveAccessibleDescription(/Ждут вашего решения — 1/);
  await swaps.click();
  await this.page.getByRole('button', { name: 'Согласиться', exact: true }).click();
  await expect(this.page.getByText('На согласовании', { exact: true })).toBeVisible();
  await expect(swaps).toHaveAccessibleDescription('');
});

Then('до решения управляющего у Киры остаётся смена в «Кедре»', async function () {
  await this.page.getByRole('link', { name: 'Расписание', exact: true }).click();
  const shifts = this.page.getByRole('article');
  await expect(shifts).toHaveCount(1);
  await expect(shifts).toContainText('Кедр');
});

When('управляющий одобряет обмен Яны и Киры в планировании', async function () {
  await this.openAs(manager);
  await expect(this.page.getByRole('link', { name: 'Обмены', exact: true })).toHaveAccessibleDescription(/Ждут вашего решения — 1/);
  await this.page.getByRole('link', { name: 'Обмены', exact: true }).click();
  const decision = this.page.waitForResponse(response =>
    response.request().method() === 'PUT' && new URL(response.url()).pathname.endsWith('/approve'));
  await this.page.getByRole('button', { name: 'Одобрить', exact: true }).click();
  expect((await decision).ok()).toBe(true);
});

Then('Яна видит смену в «Кедре», а Кира видит смену в «Вербе»', async function () {
  for (const [barista, newShop] of [[this.yana, 'Кедр'], [this.kira, 'Верба']]) {
    await this.openAs(barista, true);
    const shifts = this.page.getByRole('article');
    await expect(shifts).toHaveCount(1);
    await expect(shifts).toContainText(newShop);
    await this.page.getByRole('link', { name: 'Обмены', exact: true }).click();
    await this.page.getByRole('tab', { name: barista === this.yana ? 'Исходящие' : 'Входящие' }).click();
    await expect(this.page.getByText('Одобрена', { exact: true })).toBeVisible();
  }
});
