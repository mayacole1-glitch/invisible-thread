import type { Artwork } from '../types';
import { colorDistance, stem, words } from './lexicon';
import type { Profile } from './profile';

export interface Scored {
  artwork: Artwork;
  score: number; // raw
  match: number; // 0..1, normalized across the pool (used for ray length on the charm)
  why: string[]; // which signals matched, for fallback reasons
}

const textCache = new Map<string, Set<string>>();
function artworkStems(a: Artwork) {
  let s = textCache.get(a.id);
  if (!s) {
    s = new Set(words(`${a.title} ${a.description ?? ''} ${a.medium} ${a.factCard ?? ''}`).map(stem));
    textCache.set(a.id, s);
  }
  return s;
}

/** Small deterministic jitter so equal scores don't always resolve the same way for every visitor. */
function jitter(seed: string, id: string) {
  let h = 2166136261;
  for (const c of seed + id) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h >>> 0) % 1000) / 1000;
}

export function scoreAll(pool: Artwork[], p: Profile, seed: string): Scored[] {
  const scored = pool.map((a) => {
    let score = 0;
    const why: string[] = [];
    for (const t of a.tags.themes) {
      const w = p.themes[t];
      if (w) { score += 2 * w; why.push(`theme:${t}`); }
    }
    const stems = artworkStems(a);
    for (const k of p.keywords) {
      if (stems.has(k)) { score += 1.5; why.push(`word:${k}`); }
    }
    const style = p.styles[a.shapeStyle];
    if (style) { score += 1.5 * style; why.push(`style:${a.shapeStyle}`); }
    if (p.color && a.tags.colors.length) {
      const d = Math.min(...a.tags.colors.map((c) => colorDistance(p.color!, c)));
      if (d < 0.35) { score += 2 * (1 - d / 0.35); why.push('color'); }
    }
    if (a.curated) score += 0.5; // verified floor + fact card
    if (a.description || a.factCard) score += 0.3; // more to say at the station
    score += jitter(seed, a.id) * (p.open ? 3 : 0.8); // open visitors get more surprises
    return { artwork: a, score, match: 0, why };
  });
  const max = Math.max(...scored.map((s) => s.score), 1);
  scored.forEach((s) => (s.match = Math.round((s.score / max) * 100) / 100));
  return scored.sort((x, y) => y.score - x.score);
}
