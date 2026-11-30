import { useSyncExternalStore } from 'react';
import type { Position } from '@/entities/workforce/@x/session';

export interface Session {
  accessToken: string;
  employeeId: string;
  fullName: string;
  position: Position;
}

const key = 'coffee-schedule.session';
const listeners = new Set<() => void>();

function restore(): Session | null {
  try {
    const session = JSON.parse(sessionStorage.getItem(key) ?? 'null') as Session | null;
    if (!session?.accessToken || !session.employeeId || !session.fullName) return null;
    if (!['Manager', 'ShiftLead', 'Barista', 'Trainee'].includes(session.position)) return null;
    return session;
  } catch {
    return null;
  }
}

let session = restore();
export const getSession = () => session;

export function setSession(next: Session | null) {
  session = next;
  if (next) sessionStorage.setItem(key, JSON.stringify(next));
  else sessionStorage.removeItem(key);
  listeners.forEach(notify => notify());
}

function subscribe(notify: () => void) {
  listeners.add(notify);
  return () => { listeners.delete(notify); };
}

export function useSession() {
  return useSyncExternalStore(subscribe, getSession);
}
