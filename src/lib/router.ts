import { useSyncExternalStore } from 'react';

/**
 * Minimal hash router (GitHub Pages serves only index.html, so all routing
 * lives after the #). Avoids adding react-router as a dependency.
 */

export type RouteName =
  | 'home'
  | 'card'
  | 'calibrate'
  | 'route'
  | 'station'
  | 'reveal'
  | 'export'
  | 'admin'
  | 'notFound';

export interface Route {
  name: RouteName;
  params: Record<string, string>;
  query: URLSearchParams;
  path: string;
}

const PATTERNS: Array<[RouteName, RegExp, string[]]> = [
  ['home', /^\/?$/, []],
  ['card', /^\/card\/([^/]+)\/?$/, ['cardId']],
  ['calibrate', /^\/calibrate\/?$/, []],
  ['route', /^\/route\/?$/, []],
  ['station', /^\/station\/([^/]+)\/?$/, ['stationId']],
  ['reveal', /^\/reveal\/?$/, []],
  ['export', /^\/export\/?$/, []],
  ['admin', /^\/admin\/?$/, []],
];

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const [path, qs = ''] = raw.split('?');
  const query = new URLSearchParams(qs);
  for (const [name, re, keys] of PATTERNS) {
    const m = path.match(re);
    if (m) {
      const params: Record<string, string> = {};
      keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])));
      return { name, params, query, path };
    }
  }
  return { name: 'notFound', params: {}, query, path };
}

function subscribe(cb: () => void) {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
}

const getHash = () => window.location.hash;

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, getHash);
  return parseHash(hash);
}

export function navigate(path: string, { replace = false } = {}) {
  const target = '#' + (path.startsWith('/') ? path : '/' + path);
  if (replace) {
    const url = window.location.href.split('#')[0] + target;
    window.history.replaceState(null, '', url);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  } else {
    window.location.hash = target;
  }
}

export const href = (path: string) => '#' + (path.startsWith('/') ? path : '/' + path);
