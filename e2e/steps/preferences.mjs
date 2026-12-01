import { Given, When, Then } from '@cucumber/cucumber';
import { expect } from '@playwright/test';
import { employee, manager, shop } from './support.mjs';

const comment = 'Экзамен в понедельник';

async function openPreferences(world) {
  await world.openAs(world.sofia, true);
  await world.page.getByRole('link', { name: 'Пожелания', exact: true }).click();
}

async function openCandidates(world) {
  await world.openAs(manager);
  await world.chooseShop('Терраса');
  await world.page.getByRole('button', { name: 'Новая смена', exact: true }).click();
}

function candidate(world) {
  return world.page.getByRole('group', { name: 'Выбор сотрудника' })
    .locator('label').filter({ hasText: world.sofia.name });
}

Given('Софья закреплена за кофейней «Терраса»', async function () {
  this.sofia = await employee('Софья Зуева', 'sofia-wishes', await shop('Терраса'));
});

When('Софья с телефона указывает, что не может выйти в понедельник', async function () {
  await openPreferences(this);
  await this.page.getByRole('button', { name: 'Добавить пожелание' }).click();
  const dialog = this.page.getByRole('dialog', { name: 'Новое пожелание' });
  await dialog.getByRole('radio', { name: 'Не смогу выйти' }).check();
  await expect(dialog.getByRole('checkbox', { name: 'Весь день' })).toBeChecked();
  await dialog.getByLabel('Комментарий').fill(comment);
  await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
  await expect(this.page.getByRole('status').filter({ hasText: 'Пожелание сохранено' })).toBeVisible();
});

Then('её пожелание видно в личном списке после обновления', async function () {
  await this.page.reload();
  const item = this.page.getByRole('listitem').filter({ hasText: comment });
  await expect(item).toContainText('понедельник');
  await expect(item).toContainText('Не смогу выйти');
  await expect(item).toContainText('Весь день');
});

When('управляющий подбирает кандидатов на эту смену', async function () {
  await openCandidates(this);
});

Then('недоступность Софьи видна рядом с её именем', async function () {
  await expect(candidate(this)).toContainText(comment);
  await expect(candidate(this).getByRole('radio', { name: this.sofia.name })).toBeEnabled();
});

When('Софья удаляет своё пожелание', async function () {
  await openPreferences(this);
  const item = this.page.getByRole('listitem').filter({ hasText: comment });
  await item.getByRole('button', { name: /^Удалить пожелание/ }).click();
  const confirmation = this.page.getByRole('dialog', { name: 'Удалить пожелание?' });
  await confirmation.getByRole('button', { name: 'Удалить', exact: true }).click();
  await expect(this.page.getByRole('status').filter({ hasText: 'Пожелание удалено' })).toBeVisible();
  await expect(this.page.getByText('На этот месяц пожеланий нет')).toBeVisible();
});

Then('при новом подборе кандидатов у Софьи больше нет предупреждения', async function () {
  await openCandidates(this);
  const row = candidate(this);
  await expect(row.getByRole('radio', { name: this.sofia.name })).toBeEnabled();
  await expect(row).not.toContainText(comment);
});
