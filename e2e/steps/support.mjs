import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { After, AfterAll, Before, BeforeAll, Status, World, setDefaultTimeout, setWorldConstructor } from '@cucumber/cucumber';
import { chromium, expect } from '@playwright/test';

const origin = process.env.COFFEE_E2E_ORIGIN;
export const apiOrigin = process.env.COFFEE_E2E_API_ORIGIN;
let browser;
let managerToken;
let nextEmployeeNumber = 1;
function password() {
  const value = randomBytes(18).toString('base64url');
  if (process.env.GITHUB_ACTIONS === 'true') process.stdout.write('\n::add-mask::' + value + '\n');
  return value;
}
export const manager = { email: 'manager@network.example', password: password() };

const monday = new Date();
monday.setUTCHours(12, 0, 0, 0);
monday.setUTCDate(monday.getUTCDate() + ((8 - monday.getUTCDay()) % 7 || 7));
export function day(offset) {
  return new Date(monday.getTime() + offset * 86_400_000).toISOString().slice(0, 10);
}

async function post(path, body, token = managerToken) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(apiOrigin + '/api/v1' + path, { method: 'POST', headers, body: JSON.stringify(body) });
  if (!response.ok) throw new Error('Создание исходных данных: POST ' + path + ' → ' + response.status);
  if (response.status !== 204) return response.json();
}

export async function shop(name) {
  return post('/shops', { name, address: 'Набережная, 8', timeZoneId: 'UTC', openingTime: '08:00:00', closingTime: '14:00:00' });
}

export function account(slug) {
  return {
    email: slug + '@team.example',
    password: password(),
    phone: '+7' + String(nextEmployeeNumber++).padStart(10, '0'),
  };
}

export async function employee(name, slug, primaryShop, position = 'Barista') {
  const login = account(slug);
  const created = await post('/employees', {
    ...login, fullName: name, position, primaryCoffeeShopId: primaryShop?.id,
  });
  return { ...login, id: created.id, name };
}

export function assignShop(employee, additionalShop) {
  return post('/employees/' + employee.id + '/shops/' + additionalShop.id);
}

export function preferredMonday(employee) {
  return post('/employees/' + employee.id + '/preferences', {
    fromDate: day(0), toDate: day(0), type: 'Preferred', startTime: '08:00:00', endTime: '14:00:00', comment: 'Могу открыть кофейню',
  });
}

export async function shift(coffeeShop, employee, offset, publish, {
  startsAt = day(offset) + 'T08:00:00Z', endsAt = day(offset) + 'T14:00:00Z',
} = {}) {
  const created = await post('/shifts', {
    coffeeShopId: coffeeShop.id, assignedEmployeeId: employee.id, requiredPosition: 'Barista',
    startsAt, endsAt,
  });
  if (publish) await post('/shifts/' + created.id + '/publish');
  return created;
}

class ScheduleWorld extends World {
  requests = [];

  async open(mobile = false) {
    await this.context?.close();
    this.context = await browser.newContext({
      baseURL: origin, locale: 'ru-RU', timezoneId: 'UTC', isMobile: mobile, hasTouch: mobile,
      viewport: mobile ? { width: 320, height: 640 } : { width: 1440, height: 900 },
    });
    this.page = await this.context.newPage();
    this.page.on('response', response => {
      const path = new URL(response.url()).pathname;
      if (path.startsWith('/api/')) this.requests.push([response.request().method(), path, response.status()].join(' '));
    });
    await this.page.clock.setFixedTime(monday);
    await this.page.goto('/');
  }

  async submitLogin(account) {
    await this.page.getByRole('textbox', { name: /Рабочая почта/ }).fill(account.email);
    await this.page.locator('input[autocomplete="current-password"]').fill(account.password);
    const response = this.page.waitForResponse(r => r.url() === apiOrigin + '/api/v1/auth/login' && r.request().method() === 'POST');
    await this.page.getByRole('button', { name: 'Войти', exact: true }).click();
    return response;
  }

  async login(account) {
    const response = await this.submitLogin(account);
    expect(response.status()).toBe(200);
    this.token = (await response.json()).accessToken;
    await expect(this.page.getByRole('button', { name: 'Выйти из аккаунта' })).toBeVisible();
  }

  async openAs(account, mobile = false) {
    await this.open(mobile);
    await this.login(account);
  }

  async chooseShop(name) {
    await this.page.getByRole('combobox', { name: 'Кофейня', exact: true }).click();
    await this.page.getByRole('option', { name, exact: true }).click();
  }
}

setWorldConstructor(ScheduleWorld);
setDefaultTimeout(30_000);

BeforeAll(async () => {
  if (!origin || !apiOrigin) throw new Error('Запустите e2e/run.sh для подготовки изолированной базы.');
  const result = await post('/auth/bootstrap', { ...manager, fullName: 'Управляющий сети', phone: '+70000000000' });
  managerToken = result.accessToken;
  browser = await chromium.launch();
});

Before(function () {
  this.newPassword = password();
});

After(async function ({ result, pickle }) {
  try {
    if (result?.status !== Status.PASSED) {
      const dir = join(process.env.COFFEE_E2E_ARTIFACTS, pickle.id);
      await mkdir(dir, { recursive: true });
      // Keep HTTP credentials, response bodies and browser storage out of public artifacts.
      await writeFile(join(dir, 'requests.txt'), [pickle.name, ...this.requests].join('\n'));
      if (this.page && !this.page.isClosed()) await this.page.screenshot({
        path: join(dir, 'screen.png'), mask: [this.page.locator('input[autocomplete*="password"]')],
      });
    }
  } finally {
    await this.context?.close();
  }
});

AfterAll(async () => { await browser?.close(); });
