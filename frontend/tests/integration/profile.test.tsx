// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, expect, it, vi } from 'vitest';
import { App } from '@/app/App';
import { setSession } from '@/entities/session';

afterEach(() => {
  cleanup();
  setSession(null);
  vi.unstubAllGlobals();
});

it('сотрудник открывает профиль, сохраняет имя и меняет свой пароль', async () => {
  const account = { employeeId: 'barista', position: 'Barista' as const, fullName: 'Анна Волкова' };
  const fetchApi = vi.fn<typeof fetch>(async (input, init) => {
    if (input === 'http://localhost:5118/api/v1/profile/me') {
      if (init?.method === 'PATCH') Object.assign(account, JSON.parse(String(init.body)));
      return Response.json({ ...account, avatar: null });
    }
    if (input === 'http://localhost:5118/api/v1/profile/me/password' && init?.method === 'PUT') return new Response(null, { status: 204 });
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal('fetch', fetchApi);
  vi.stubGlobal('matchMedia', (media: string) => Object.assign(new EventTarget(), { media, matches: false }));
  vi.stubGlobal('scrollTo', vi.fn());
  HTMLElement.prototype.scrollTo = vi.fn();
  const user = userEvent.setup();
  setSession({ ...account, accessToken: 'profile-test' });
  window.location.hash = '/profile';
  render(<App />);

  const profile = await screen.findByRole('heading', { name: 'Мой профиль' });
  expect(profile).toBeVisible();
  await user.click(await screen.findByRole('button', { name: 'Изменить имя' }));
  const name = await screen.findByRole('textbox', { name: 'Имя и фамилия' });
  expect(name).toHaveValue('Анна Волкова');
  await user.clear(name);
  await user.type(name, 'Анна Береговая');
  await user.click(screen.getByRole('button', { name: 'Сохранить имя' }));
  expect(await screen.findByText('Имя сохранено')).toBeVisible();
  expect(within(screen.getByRole('complementary')).getByRole('link', { name: /Анна Береговая/ })).toBeInTheDocument();

  await user.click(screen.getByRole('button', { name: 'Пароль' }));
  await user.type(await screen.findByLabelText('Текущий пароль', { exact: false, selector: 'input' }), 'previous-password');
  await user.type(screen.getByLabelText('Новый пароль', { exact: false, selector: 'input' }), 'different-password');
  await user.type(screen.getByLabelText('Повторите пароль', { exact: false, selector: 'input' }), 'mismatch');
  await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(await screen.findByText('Пароли должны совпадать')).toBeVisible();
  const confirmation = screen.getByLabelText(/Повторите пароль/, { selector: 'input' });
  await user.clear(confirmation);
  await user.type(confirmation, 'different-password');
  await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));
  expect(await screen.findByText('Пароль изменён')).toBeVisible();
  expect(fetchApi).toHaveBeenCalledWith('http://localhost:5118/api/v1/profile/me/password', expect.objectContaining({
    method: 'PUT', body: JSON.stringify({ currentPassword: 'previous-password', newPassword: 'different-password' }),
  }));
});
