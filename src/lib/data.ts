import pool from '../data/pool.json';
import reviewedJson from '../data/connections.json';
import type { Artwork, Connection, Exhibition } from './types';

/**
 * Route pool: on-view works from the MoMA API (CC0 metadata, normalized and
 * filtered by us) plus team-curated overrides. Built by scripts/moma/build-pool.mjs.
 */
export const artworks = pool.artworks as Artwork[];
export const exhibitions = pool.exhibitions as Exhibition[];
export const poolMeta = pool.meta;

/** Human-reviewed connections (src/data/connections.json). These win over derived ones. */
const reviewed = (reviewedJson as Omit<Connection, 'source'>[]).map((c) => ({ ...c, source: 'reviewed' as const }));

const byId = new Map(artworks.map((a) => [a.id, a]));
const exById = new Map(exhibitions.map((e) => [e.id, e]));
export const getArtwork = (id: string) => byId.get(id);

/** Collection rehang records ("Painting and Sculpture Changes 2015") are not meaningful links. */
function isMeaningfulExhibition(e: Exhibition) {
  if (/\bchanges\b|rotation|rehang|collection galleries|permanent collection/i.test(e.title)) return false;
  return (e.objectCount ?? 0) <= 400;
}

/**
 * The documented connection between two works, if any, in either direction.
 * 1. a human-reviewed connection, else
 * 2. a shared MoMA exhibition (smallest exhibition first: the most specific link).
 * Both are facts; nothing here is generated.
 */
export function findConnection(a: string, b: string): Connection | undefined {
  const r = reviewed.find((c) => (c.from === a && c.to === b) || (c.from === b && c.to === a));
  if (r) return r;
  const A = byId.get(a), B = byId.get(b);
  if (!A || !B) return undefined;
  const shared = A.exhibitionIds
    .filter((id) => B.exhibitionIds.includes(id))
    .map((id) => exById.get(id))
    .filter((e): e is Exhibition => !!e && isMeaningfulExhibition(e))
    .sort((x, y) => (x.objectCount ?? 1e9) - (y.objectCount ?? 1e9));
  const ex = shared[0];
  if (!ex) return undefined;
  return {
    id: `ex-${ex.id}-${[a, b].sort().join('-')}`,
    from: a,
    to: b,
    type: 'exhibited-together',
    text: `Both works were shown in the MoMA exhibition “${ex.title}”${ex.dates ? ` (${ex.dates})` : ''}.`,
    source: 'moma-data',
  };
}

export function getConnectionById(id: string | null, from: string, to: string): Connection | undefined {
  if (!id) return undefined;
  const c = findConnection(from, to);
  return c && c.id === id ? c : undefined;
}

/** The facts Claude is allowed to use about a work: MoMA metadata + our fact card. */
export function factsFor(a: Artwork): string {
  const parts = [
    `${a.title} by ${a.artist}${a.artists[0]?.bio ? ` (${a.artists[0].bio})` : ''}, ${a.date}.`,
    `${a.classification}; ${a.medium}.`,
  ];
  if (a.description) parts.push(`MoMA description: ${a.description}`);
  if (a.factCard) parts.push(`Fact card: ${a.factCard}`);
  return parts.join(' ');
}

/** Visitor-facing floor text. Only verified floors are stated as fact. */
export function floorLabel(a: Artwork): string {
  if (a.floor == null) return 'Ask a guard where to find it';
  if (a.floorSource === 'verified' || a.floorSource === 'moma-current') return `Floor ${a.floor}${a.gallery ? `, gallery ${a.gallery}` : ''}`;
  return `Likely on floor ${a.floor} (check the gallery map)`;
}
