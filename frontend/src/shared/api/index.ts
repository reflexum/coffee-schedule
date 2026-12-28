import { Capacitor, CapacitorHttp } from '@capacitor/core';

let currentToken: () => string | undefined = () => undefined;
let onExpired: (token: string) => void = () => {};

export function configureApiSession(read: typeof currentToken, expired: typeof onExpired) {
  currentToken = read;
  onExpired = expired;
}

interface ProblemDetails {
  title?: string;
  detail?: string;
  errors?: Record<string, string[]>;
}

export class ApiError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = currentToken();
  const headers = new Headers(options.headers);
  if (token) headers.set('Authorization', 'Bearer ' + token);
  if (options.body) headers.set('Content-Type', 'application/json');
  const wantsCsv = headers.get('Accept') === 'text/csv';
  const route = '/api/v1' + path;
  let status: number;
  let data: unknown;
  try {
    if (Capacitor.isNativePlatform()) {
      const origin = import.meta.env.VITE_NATIVE_API_ORIGIN;
      if (!origin) throw new ApiError(0, 'Для мобильной сборки укажите адрес сервера в VITE_NATIVE_API_ORIGIN.');
      const response = await CapacitorHttp.request({
        url: new URL(route, origin).href,
        method: options.method ?? 'GET',
        headers: Object.fromEntries(headers),
        data: typeof options.body === 'string' ? JSON.parse(options.body) : undefined,
        responseType: wantsCsv ? 'arraybuffer' : undefined,
        connectTimeout: 12000,
        readTimeout: 20000,
      });
      status = response.status;
      const contentType = new Headers(response.headers).get('content-type');
      data = response.data;
      if (wantsCsv && typeof data === 'string' && (contentType?.includes('text/csv')
        || (contentType?.includes('json') && !data.trimStart().startsWith('{')))) {
        // Binary transport preserves CRLF and embedded line breaks on Android.
        data = new TextDecoder().decode(Uint8Array.from(atob(data), c => c.charCodeAt(0)));
      }
      if (typeof data === 'string' && data && contentType?.includes('json')) data = JSON.parse(data);
    } else {
      const defaultApi = new URL(window.location.origin);
      if (defaultApi.protocol === 'http:') defaultApi.port = '5118';
      const url = new URL(route, import.meta.env.VITE_API_ORIGIN || defaultApi.origin);
      const response = await fetch(url.href, { ...options, headers });
      status = response.status;
      const body = await response.text();
      if (body && response.headers.get('content-type')?.includes('json')) data = JSON.parse(body);
      else if (response.ok && wantsCsv && response.headers.get('content-type')?.includes('text/csv')) data = body;
      else if (response.ok && body) throw new Error('Unexpected response');
    }
  } catch (error) {
    if (error instanceof ApiError || options.signal?.aborted) throw error;
    throw new ApiError(0, 'Не удалось связаться с сервером. Проверьте подключение и попробуйте ещё раз.');
  }
  if (status < 200 || status >= 300) {
    if (status === 401 && token) onExpired(token);
    const problem = (data ?? {}) as ProblemDetails;
    const messages = problem.errors && Object.values(problem.errors).flat().join(' ');
    throw new ApiError(status, messages || problem.detail || problem.title || 'Запрос не выполнен (' + status + ').');
  }
  return data as T;
}
