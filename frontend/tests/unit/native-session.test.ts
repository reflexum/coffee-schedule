import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { getSession, restoreSession, setSession } from '@/entities/session';

vi.mock('@capacitor/core', () => ({ Capacitor: { isNativePlatform: () => true } }));
vi.mock('capacitor-secure-storage-plugin', () => ({
  SecureStoragePlugin: { set: vi.fn().mockResolvedValue({ value: true }), get: vi.fn(), remove: vi.fn().mockResolvedValue({ value: true }) },
}));

const account = { accessToken: 'test-session', employeeId: 'me', fullName: 'Анна Волкова', position: 'Barista' } as const;

beforeEach(() => {
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: vi.fn((key: string, value: string) => store.set(key, value)),
    removeItem: (key: string) => store.delete(key),
  });
  vi.clearAllMocks();
});

afterEach(() => { vi.unstubAllGlobals(); });

it('Capacitor восстанавливает сессию из защищённого хранилища и удаляет при выходе', async () => {
  await setSession(account);
  const [saved] = vi.mocked(SecureStoragePlugin.set).mock.calls[0];
  expect(JSON.parse(saved.value)).toEqual(account);
  vi.resetModules();
  const afterRestart = await import('@/entities/session');
  expect(afterRestart.getSession()).toBeNull();
  vi.mocked(SecureStoragePlugin.get).mockResolvedValueOnce(saved);
  await afterRestart.restoreSession();
  expect(SecureStoragePlugin.get).toHaveBeenCalledWith({ key: saved.key });
  expect(afterRestart.getSession()).toEqual(account);
  await afterRestart.setSession(null);
  expect(SecureStoragePlugin.remove).toHaveBeenCalledWith({ key: saved.key });
  expect(afterRestart.getSession()).toBeNull();
});

it('при первом входе и повреждённых данных открывается форма входа', async () => {
  vi.mocked(SecureStoragePlugin.get).mockRejectedValueOnce(new Error('Missing item')).mockResolvedValueOnce({ value: '{' });
  await restoreSession();
  expect(getSession()).toBeNull();
  await restoreSession();
  expect(getSession()).toBeNull();
});

it('после отказа защищённого хранилища удалить токен перезапуск не отменяет выход', async () => {
  await setSession(account);
  const [saved] = vi.mocked(SecureStoragePlugin.set).mock.calls[0];
  vi.mocked(SecureStoragePlugin.remove).mockRejectedValueOnce(new Error('Device locked'));
  await setSession(null);
  vi.resetModules();
  const reopened = await import('@/entities/session');
  vi.mocked(SecureStoragePlugin.get).mockResolvedValue(saved);
  await reopened.restoreSession();
  expect(reopened.getSession()).toBeNull();
  expect(localStorage.setItem).toHaveBeenCalledWith(expect.any(String), '1');

  const next = { ...account, accessToken: 'new-token' };
  await reopened.setSession(next);
  vi.mocked(SecureStoragePlugin.get).mockResolvedValueOnce({ value: JSON.stringify(next) });
  vi.resetModules();
  const signedIn = await import('@/entities/session');
  await signedIn.restoreSession();
  expect(signedIn.getSession()).toEqual(next);
});

it('отложенный ответ хранилища при изменении имени не восстанавливает вход после выхода', async () => {
  await setSession(account);
  let finish!: () => void;
  vi.mocked(SecureStoragePlugin.set).mockReturnValueOnce(new Promise(resolve => {
    finish = () => resolve({ value: true });
  }));
  const saving = setSession({ ...account, fullName: 'Анна Орлова' });
  await setSession(null);
  finish();
  await saving;
  expect(getSession()).toBeNull();
});
