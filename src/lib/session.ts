import { useSyncExternalStore } from 'react';
import type { Session } from './types';

/**
 * Session storage. The MVP keeps everything in localStorage behind the
 * SessionStore interface; a real backend (e.g. Supabase) can implement the
 * same interface later without touching the screens.
 */
export interface SessionStore {
  load(cardId: string): Session | null;
  save(session: Session): void;
  remove(cardId: string): void;
  list(): Session[];
  getActiveCardId(): string | null;
  setActiveCardId(cardId: string | null): void;
}

const PREFIX = 'it:session:';
const ACTIVE = 'it:active';

class LocalStorageStore implements SessionStore {
  load(cardId: string): Session | null {
    try {
      const raw = localStorage.getItem(PREFIX + cardId);
      return raw ? (JSON.parse(raw) as Session) : null;
    } catch {
      return null;
    }
  }
  save(session: Session) {
    localStorage.setItem(PREFIX + session.cardId, JSON.stringify(session));
  }
  remove(cardId: string) {
    localStorage.removeItem(PREFIX + cardId);
    if (this.getActiveCardId() === cardId) this.setActiveCardId(null);
  }
  list(): Session[] {
    const out: Session[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(PREFIX)) {
        const s = this.load(key.slice(PREFIX.length));
        if (s) out.push(s);
      }
    }
    return out.sort((a, b) => b.updatedAt - a.updatedAt);
  }
  getActiveCardId() {
    return localStorage.getItem(ACTIVE);
  }
  setActiveCardId(cardId: string | null) {
    if (cardId) localStorage.setItem(ACTIVE, cardId);
    else localStorage.removeItem(ACTIVE);
  }
}

export const store: SessionStore = new LocalStorageStore();

// ---------- change notification for React ----------
const listeners = new Set<() => void>();
let version = 0;
function emit() {
  version++;
  listeners.forEach((l) => l());
}
function subscribe(cb: () => void) {
  listeners.add(cb);
  // Keep tabs in sync (e.g. #/admin open in a second tab during the demo).
  const onStorage = (e: StorageEvent) => {
    if (e.key?.startsWith('it:')) emit();
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener('storage', onStorage);
  };
}

// Cache the parsed session per version so useSyncExternalStore gets a stable reference.
let cache: { version: number; session: Session | null } = { version: -1, session: null };
function getActiveSession(): Session | null {
  if (cache.version !== version) {
    const id = store.getActiveCardId();
    cache = { version, session: id ? store.load(id) : null };
  }
  return cache.session;
}

export function useActiveSession(): Session | null {
  return useSyncExternalStore(subscribe, getActiveSession, getActiveSession);
}

// ---------- operations ----------
export function newSession(cardId: string): Session {
  const now = Date.now();
  return {
    cardId,
    createdAt: now,
    updatedAt: now,
    phase: 'new',
    calibration: {},
    calibrationStep: 0,
    route: null,
    sharedStops: [],
    finalShape: null,
  };
}

/** Load the card's session, creating it if this is the card's first tap. */
export function openCard(cardId: string): { session: Session; isNew: boolean } {
  let session = store.load(cardId);
  const isNew = !session;
  if (!session) {
    session = newSession(cardId);
    store.save(session);
  }
  store.setActiveCardId(cardId);
  emit();
  return { session, isNew };
}

export function updateActive(mutate: (s: Session) => Session | void) {
  const id = store.getActiveCardId();
  if (!id) return;
  const current = store.load(id);
  if (!current) return;
  const draft = structuredClone(current);
  const next = mutate(draft) ?? draft;
  next.updatedAt = Date.now();
  store.save(next);
  emit();
}

export function replaceSession(session: Session) {
  store.save(session);
  emit();
}

export function resetCard(cardId: string) {
  store.remove(cardId);
  emit();
}

export function resetAll() {
  store.list().forEach((s) => store.remove(s.cardId));
  store.setActiveCardId(null);
  emit();
}

export function setActive(cardId: string | null) {
  store.setActiveCardId(cardId);
  emit();
}

/** Where a returning card should land. */
export function resumePath(s: Session): string {
  if (s.phase === 'new' || s.phase === 'calibrating' || !s.route) return '/calibrate';
  if (s.phase === 'revealed') return '/reveal';
  if (s.phase === 'exported') return '/export';
  return '/route';
}

export function completedCount(s: Session | null): number {
  return s?.route?.filter((r) => r.status === 'completed').length ?? 0;
}
