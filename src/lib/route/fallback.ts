import { findConnection } from '../data';
import type { Artwork, RouteStop } from '../types';
import type { Profile } from './profile';
import type { Scored } from './score';
import { walkingOrder } from './order';

export const DEFAULT_STOPS = 7;
export const MIN_STOPS = 5;
export const MAX_STOPS = 12;

/**
 * Pick a diverse set from the scored pool: at most one famous work, one work per
 * artist, no more than two of any classification, and a spread across floors.
 */
export function selectDiverse(scored: Scored[], n = DEFAULT_STOPS): Scored[] {
  const picked: Scored[] = [];
  const artists = new Set<number>();
  const perClass = new Map<string, number>();
  let famous = 0;
  for (const s of scored) {
    if (picked.length >= n) break;
    const a = s.artwork;
    if (a.famous && famous >= 1) continue;
    if (a.artists.some((p) => artists.has(p.id))) continue;
    if ((perClass.get(a.classification) ?? 0) >= 2) continue;
    picked.push(s);
    a.artists.forEach((p) => artists.add(p.id));
    perClass.set(a.classification, (perClass.get(a.classification) ?? 0) + 1);
    if (a.famous) famous++;
  }
  return picked;
}

const THEME_PHRASE: Record<string, string> = {
  water: 'water', night: 'night and darkness', city: 'the city', body: 'the body', portrait: 'people and faces',
  nature: 'the natural world', light: 'light', home: 'home and interiors', machine: 'machines', music: 'sound and rhythm',
  play: 'play', time: 'time', geometry: 'shape and structure', color: 'color', language: 'words and signs', everyday: 'everyday things',
};
const STYLE_PHRASE: Record<string, string> = {
  geometric: 'sharp, structured forms', organic: 'soft, organic forms', textile: 'woven, layered textures', figurative: 'the human figure',
};

/** Template reason, clearly framed as our interpretation of their answers. Varies by stop. */
export function templateReason(s: Scored, p: Profile, index = 0): string {
  const a = s.artwork;
  const kind = a.classification.toLowerCase();
  const theme = s.why.find((w) => w.startsWith('theme:'))?.slice(6);
  const word = s.why.find((w) => w.startsWith('word:'))?.slice(5);
  const style = s.why.find((w) => w.startsWith('style:'))?.slice(6);
  const t = theme ? THEME_PHRASE[theme] ?? theme : null;
  const options: string[] = [];
  if (p.wish && t) options.push(`You wished everything were a little more “${p.wish}”. We picked this ${kind} because we read it as being about ${t}.`);
  if (t) options.push(`Your answers kept circling ${t}. In our reading, so does this ${kind}.`);
  if (t) options.push(`A stop for the part of you that thinks about ${t}, at least as we read this work.`);
  if (word) options.push(`You used the word “${word}”, and something like it appears in this work’s title or MoMA description.`);
  if (style) options.push(`Your answers leaned toward ${STYLE_PHRASE[style]}. This ${kind} has them.`);
  if (!options.length) options.push(`A wild card: a ${kind} from ${a.date}, here to widen your thread.`);
  return options[index % options.length];
}

/** Dotted-line link between consecutive stops (interpretation). */
export function templateLink(prev: Artwork, next: Artwork): string {
  const theme = next.tags.themes.find((t) => prev.tags.themes.includes(t));
  if (theme) return `Both can be read as being about ${THEME_PHRASE[theme] ?? theme}.`;
  const mat = next.tags.materials.find((m) => prev.tags.materials.includes(m));
  if (mat) return `Both are made with ${mat}.`;
  if (prev.shapeStyle === next.shapeStyle) return `Both lean toward ${STYLE_PHRASE[next.shapeStyle]}.`;
  return `A jump from ${prev.classification.toLowerCase()} to ${next.classification.toLowerCase()}.`;
}

export function toStops(works: Artwork[], reasons: Map<string, string>, links: Map<string, string>, match: Map<string, number>): RouteStop[] {
  return works.map((a, i) => {
    const prev = works[i - 1];
    return {
      artworkId: a.id,
      personalReason: reasons.get(a.id) ?? '',
      personalLink: prev ? links.get(a.id) ?? templateLink(prev, a) : undefined,
      connectionId: prev ? findConnection(prev.id, a.id)?.id ?? null : null,
      status: 'upcoming',
      matchStrength: match.get(a.id) ?? 0.5,
    };
  });
}

export function fallbackRoute(scored: Scored[], p: Profile, n = DEFAULT_STOPS): { stops: RouteStop[]; intro: string } {
  const picked = selectDiverse(scored, n);
  const works = walkingOrder(picked.map((s) => s.artwork));
  const order = new Map(works.map((a, i) => [a.id, i]));
  const reasons = new Map(picked.map((s) => [s.artwork.id, templateReason(s, p, order.get(s.artwork.id) ?? 0)]));
  const match = new Map(picked.map((s) => [s.artwork.id, s.match]));
  return {
    stops: toStops(works, reasons, new Map(), match),
    intro: `${works.length} works, from floor ${works[0]?.floor ?? '?'} down. Solid lines are documented links; dotted lines are our reading of your answers.`,
  };
}
