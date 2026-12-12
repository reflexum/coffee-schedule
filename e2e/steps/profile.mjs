import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { employee, manager, shop } from './support.mjs';

async function pictureHash(image) {
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(node => node.complete && node.naturalWidth > 0)).toBe(true);
  const source = await image.getAttribute('src');
  expect(source.startsWith('data:image/jpeg;base64,')).toBe(true);
  return createHash('sha256').update(source).digest('hex');
}

Given('Ирина работает бариста в кофейне «Сквер»', async function () {
  this.square = await shop('Сквер');
  this.irina = await employee('Ирина Касаткина', 'irina', this.square);
});

When('Ирина входит и открывает свой профиль', async function () {
  await this.open(true);
  await this.login(this.irina);
  await this.page.getByRole('link', { name: /Мой профиль/ }).click();
  await expect(this.page.getByRole('heading', { name: 'Мой профиль' })).toBeVisible();
  await expect(this.page.getByRole('link', { name: /Рабочая почта/ })).toHaveAttribute('href', 'mailto:' + this.irina.email);
  await expect(this.page.getByText('Сквер', { exact: true })).toBeVisible();
  await expect(this.page.getByText('Основная', { exact: true })).toBeVisible();
});

When('меняет имя на «Ирина Лебедева» и загружает фотографию', async function () {
  await this.page.getByRole('button', { name: 'Изменить имя' }).click();
  await this.page.getByRole('textbox', { name: /Имя и фамилия/ }).fill('Ирина Лебедева');
  await this.page.getByRole('button', { name: 'Сохранить имя' }).click();
  await expect(this.page.getByText('Имя сохранено')).toBeVisible();
  const chooser = this.page.waitForEvent('filechooser');
  await this.page.getByRole('button', { name: 'Выбрать фото' }).click();
  const photo = fileURLToPath(new URL('../../frontend/public/coffee-mascot.webp', import.meta.url));
  await (await chooser).setFiles(photo);
  await expect(this.page.getByText('Фото сохранено')).toBeVisible();
  this.pictureHash = await pictureHash(this.page.getByRole('main').locator('img'));
});

When('подтверждает текущий пароль и сохраняет новый', async function () {
  await this.page.getByRole('button', { name: 'Пароль', exact: true }).click();
  await this.page.locator('input[autocomplete="current-password"]').fill(this.irina.password);
  await this.page.getByLabel(/^Новый пароль/).and(this.page.locator('input')).fill(this.newPassword);
  await this.page.getByLabel(/^Повторите пароль/).and(this.page.locator('input')).fill(this.newPassword);
  await this.page.getByRole('button', { name: 'Сменить пароль' }).click();
  await expect(this.page.getByText('Пароль изменён')).toBeVisible();
  await this.page.getByRole('button', { name: 'Закрыть', exact: true }).click();
});

Then('старый пароль отклоняется, а с новым открывается её профиль с сохранёнными именем и фото', async function () {
  await this.page.getByRole('button', { name: 'Выйти из аккаунта' }).click();
  const rejected = await this.submitLogin(this.irina);
  expect(rejected.status()).toBe(401);
  await expect(this.page.getByRole('alert')).toContainText('Неверный email или пароль');
  await this.login({ email: this.irina.email, password: this.newPassword });
  await this.page.getByRole('link', { name: /Мой профиль · Ирина Лебедева/ }).click();
  await expect(this.page.getByRole('heading', { name: 'Ирина Лебедева' })).toBeVisible();
  await this.page.getByRole('button', { name: 'Изменить имя' }).click();
  await expect(this.page.getByRole('textbox', { name: /Имя и фамилия/ })).toHaveValue('Ирина Лебедева');
  await this.page.getByRole('button', { name: 'Закрыть', exact: true }).click();
  expect(await pictureHash(this.page.getByRole('main').locator('img'))).toBe(this.pictureHash);
});

When('управляющий выбирает исполнителя новой смены в «Сквере»', async function () {
  await this.open();
  await this.login(manager);
  await this.chooseShop('Сквер');
  await this.page.getByRole('button', { name: 'Новая смена', exact: true }).click();
});

Then('в списке кандидатов рядом с именем «Ирина Лебедева» показано её фото', async function () {
  const people = this.page.getByRole('group', { name: 'Выбор сотрудника' });
  const label = people.locator('label').filter({ hasText: 'Ирина Лебедева' });
  await expect(label.getByRole('radio', { name: 'Ирина Лебедева', exact: true })).toBeEnabled();
  expect(await pictureHash(label.locator('img'))).toBe(this.pictureHash);
});
