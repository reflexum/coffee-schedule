import { afterEach, expect, it, vi } from 'vitest';
import { CapacitorHttp } from '@capacitor/core';
import { Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { configureApiSession } from '@/shared/api';
import { downloadTimesheet } from '@/pages/timesheet/api/timesheet';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true }, CapacitorHttp: { request: vi.fn() } }));
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: vi.fn() }, Directory: { Cache: 'CACHE' }, Encoding: { UTF8: 'utf8' },
}));
vi.mock('@capacitor/share', () => ({ Share: { share: vi.fn() } }));
afterEach(() => {
  vi.clearAllMocks();
  vi.unstubAllEnvs();
  configureApiSession(() => undefined, () => {});
});

it('сохраняет байты CSV с кириллицей в кэш и передаёт URI системному меню', async () => {
  vi.stubEnv('VITE_NATIVE_API_ORIGIN', 'https://coffee.example');
  configureApiSession(() => 'session-token', () => {});
  const csv = '\ufeffФИО,Часы\r\n"Анна\r\nПетрова",6.5\r\n';
  vi.mocked(CapacitorHttp.request).mockResolvedValue({
    status: 200, url: '', headers: { 'Content-Type': 'text/csv; charset=utf-8' }, data: Buffer.from(csv).toString('base64'),
  });
  vi.mocked(Filesystem.writeFile).mockResolvedValue({ uri: 'file:///cache/report.csv' });
  await downloadTimesheet({ coffeeShopId: 'shop', from: '2025-02-02', to: '2025-02-08' });
  expect(CapacitorHttp.request).toHaveBeenCalledWith(expect.objectContaining({
    responseType: 'arraybuffer', headers: { authorization: 'Bearer session-token', accept: 'text/csv' },
  }));
  expect(Filesystem.writeFile).toHaveBeenCalledWith({ directory: 'CACHE', path: 'timesheet-shop-2025-02-02-2025-02-08.csv', data: csv, encoding: 'utf8' });
  expect(Share.share).toHaveBeenCalledWith(expect.objectContaining({ files: ['file:///cache/report.csv'] }));
});

it('показывает отказ сервера до сохранения файла', async () => {
  vi.stubEnv('VITE_NATIVE_API_ORIGIN', 'https://coffee.example');
  vi.mocked(CapacitorHttp.request).mockResolvedValue({
    status: 403, url: '', headers: { 'Content-Type': 'application/problem+json' },
    data: Buffer.from('{"detail":"Доступ закрыт"}').toString('base64'),
  });
  await expect(downloadTimesheet({ coffeeShopId: 'one', from: '2025-02-01', to: '2025-02-01' })).rejects.toThrow('Доступ закрыт');
  expect(Filesystem.writeFile).not.toHaveBeenCalled();
  expect(Share.share).not.toHaveBeenCalled();
});
