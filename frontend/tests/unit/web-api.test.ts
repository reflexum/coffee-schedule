import { afterEach, expect, it, vi } from 'vitest';
import { api } from '@/shared/api';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it.each([
  ['http://localhost:8080', '', 'http://localhost:5118'],
  ['https://coffee.example', '', 'https://coffee.example'],
  ['https://coffee.example:8443', '', 'https://coffee.example:8443'],
  ['https://coffee.example', 'https://api.example', 'https://api.example'],
])('выбирает адрес API для страницы %s при VITE_API_ORIGIN="%s"', async (origin, override, expected) => {
  vi.stubGlobal('window', { location: { origin } });
  vi.stubEnv('VITE_API_ORIGIN', override);
  const request = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal('fetch', request);

  await api('/shops');

  expect(request).toHaveBeenCalledWith(expected + '/api/v1/shops', expect.anything());
});
