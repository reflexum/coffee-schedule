import { Capacitor } from '@capacitor/core';
import { SecureStoragePlugin } from 'capacitor-secure-storage-plugin';
import { useSyncExternalStore } from 'react';
import type { Position } from '@/entities/workforce/@x/session';

export interface Session {
  accessToken: string;
  employeeId: string;
  fullName: string;
  position: Position;
}

const key = 'coffee-schedule.session';
const nativeKey = key + ':' + import.meta.env.VITE_NATIVE_API_ORIGIN;
const signedOutKey = nativeKey + ':signed-out';
const listeners = new Set<() => void>();
let session: Session | null = null;
let persistent = true;

function parse(value: string | null): Session | null {
  try {
    const data = JSON.parse(value ?? 'null') as Session | null;
    if (!data || [data.accessToken, data.employeeId, data.fullName].some(field => typeof field !== 'string' || !field)) return null;
    if (!['Manager', 'ShiftLead', 'Barista', 'Trainee'].includes(data.position)) return null;
    return data;
  } catch {
    return null;
  }
}

// Finish reading the native store before mounting the router or starting any queries.
export async function restoreSession() {
  if (Capacitor.isNativePlatform()) {
    session = null;
    try {
      if (localStorage.getItem(signedOutKey)) return;
      const saved = await SecureStoragePlugin.get({ key: nativeKey });
      session = parse(saved.value);
    } catch {
      // Missing or unavailable storage must not grant access.
    }
    return;
  }
  try {
    const tab = parse(sessionStorage.getItem(key));
    persistent = !tab;
    session = tab ?? parse(localStorage.getItem(key));
  } catch {
    session = null;
  }
}

export const getSession = () => session;

export async function setSession(next: Session | null, remember = persistent) {
  if (Capacitor.isNativePlatform()) {
    if (next) {
      const previous = session;
      try {
        await SecureStoragePlugin.set({ key: nativeKey, value: JSON.stringify(next) });
        if (previous !== session) return;
        localStorage.removeItem(signedOutKey);
      } catch {
        throw new Error('Не удалось сохранить вход на устройстве. Попробуйте ещё раз.');
      }
    } else {
      // Ignore late profile responses and parallel 401s while the native bridge is busy.
      session = null;
      // Only a logout flag goes in WebView storage. A locked keychain can refuse deletion.
      try {
        localStorage.setItem(signedOutKey, '1');
      } catch {
        // Still attempt deletion if WebView storage is unavailable.
      }
      try {
        await SecureStoragePlugin.remove({ key: nativeKey });
        localStorage.removeItem(signedOutKey);
      } catch {
        // Keep the flag until the next successful sign-in.
      }
    }
  } else {
    try {
      if (next) {
        (remember ? localStorage : sessionStorage).setItem(key, JSON.stringify(next));
        (remember ? sessionStorage : localStorage).removeItem(key);
      } else {
        const storage = persistent ? localStorage : sessionStorage;
        try {
          storage.removeItem(key);
        } catch {
          storage.setItem(key, 'null');
        }
      }
    } catch {
      // Storage can be disabled. Keep the current tab usable in memory.
    }
  }
  persistent = !next || remember;
  session = next;
  listeners.forEach(notify => notify());
}

export function watchSession() {
  if (Capacitor.isNativePlatform()) return;
  window.addEventListener('storage', event => {
    if (persistent && event.storageArea === localStorage && (event.key === key || event.key === null)
      && parse(event.newValue)?.accessToken !== session?.accessToken) {
      // Discard the previous employee's routes and query cache on a change in another tab.
      window.location.reload();
    }
  });
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}
