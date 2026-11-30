import { fileURLToPath, URL } from 'node:url';
import react from '@vitejs/plugin-react';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

export default defineConfig(({ mode }) => {
  if (mode === 'native') {
    const value = loadEnv(mode, process.cwd(), 'VITE_').VITE_NATIVE_API_ORIGIN;
    if (!value || !URL.canParse(value)) throw new Error('Задайте VITE_NATIVE_API_ORIGIN в .env.local или окружении сборки.');
    const origin = new URL(value);
    const debugLoopback = origin.protocol === 'http:' && ['127.0.0.1', 'localhost'].includes(origin.hostname);
    if ((origin.protocol !== 'https:' && !debugLoopback) || origin.pathname !== '/' || origin.search || origin.hash || origin.username || origin.password) {
      throw new Error('VITE_NATIVE_API_ORIGIN должен быть HTTPS-адресом сервера без пути. Для локальной разработки допустим http://localhost:5118.');
    }
  }
  return {
    plugins: [react()],
    test: { include: ['tests/**/*.test.{ts,tsx}'], maxWorkers: 2 },
    build: { license: { fileName: 'licenses.txt' } },
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    server: { proxy: { '/api': 'http://127.0.0.1:5118' } },
  };
});
