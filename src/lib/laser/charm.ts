import type { Artwork, RouteStop, SharedStop, ShapeStyle } from '../types';
import { textureElements, textureFor } from './collage';
import { centroid, f, pathD, pointInPoly, seededRandom, type Poly, type Pt } from './geom';
import { svgDocument } from './svgdoc';

/**
 * Keychain charm: one bold, soft-edged silhouette (see the team moodboard:
 * blobs, round-petal flowers, scalloped badges, sparkles, soft stars, wavy
 * slabs, tulips). Inspired by the route:
 *   - family      ← the shape style and themes of the works the visitor saw
 *   - count       ← number of completed stops (petals / points / bumps)
 *   - depth       ← how closely the works matched
 *   - surface     ← engraved texture of the closest-matching work's kind
 *   - tilt        ← the "a little more ___" wish word
 * Parameters are plain values so Claude can choose them later; this code
 * draws the SVG. Every family is smoothed so no corner is sharp.
 */
export type CharmFamily = 'blob' | 'flower' | 'scallop' | 'sparkle' | 'star' | 'wave' | 'tulip';

export interface CharmParams {
  family: CharmFamily;
  count: number; // petals / points / bumps / waves
  depth: number; // 0..1, how pronounced the petals/points are
  roundness: number; // 0..1, extra softening
  size: number; // mm, overall width (28–40)
  tilt: number; // degrees
  seed: number; // shape variation (blobs)
  texture: ReturnType<typeof textureFor> | 'none'; // engraved surface
  textureFrom: string | null; // artwork id the texture comes from
}

export interface Charm {
  params: CharmParams;
  caption: string;
  svg: string;
  outline: Pt[];
}

const N = 1080;
const TAU = Math.PI * 2;

/** Circular Gaussian blur on a closed list of numbers. */
function blur(v: number[], sigma: number): number[] {
  if (sigma <= 0) return v;
  const n = v.length, k = Math.ceil(sigma * 3);
  const w = Array.from({ length: 2 * k + 1 }, (_, i) => Math.exp(-((i - k) ** 2) / (2 * sigma * sigma)));
  const ws = w.reduce((a, b) => a + b, 0);
  return v.map((_, i) => w.reduce((acc, wi, j) => acc + wi * v[(i + j - k + n) % n], 0) / ws);
}

/** Smooth a closed polygon (rounds corners, keeps the silhouette). */
function blurPoly(pts: Pt[], sigma: number): Pt[] {
  const xs = blur(pts.map((p) => p[0]), sigma), ys = blur(pts.map((p) => p[1]), sigma);
  return xs.map((x, i) => [x, ys[i]]);
}

/** Resample a closed polyline to n evenly spaced points (so blurring is uniform). */
function resample(pts: Pt[], n: number): Pt[] {
  const seg = pts.map((p, i) => Math.hypot(pts[(i + 1) % pts.length][0] - p[0], pts[(i + 1) % pts.length][1] - p[1]));
  const total = seg.reduce((a, b) => a + b, 0);
  const out: Pt[] = [];
  let i = 0, acc = 0;
  for (let k = 0; k < n; k++) {
    const target = (k / n) * total;
    while (acc + seg[i] < target) acc += seg[i++];
    const t = (target - acc) / (seg[i] || 1);
    const a = pts[i], b = pts[(i + 1) % pts.length];
    out.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
  }
  return out;
}

/** Unit-size silhouette (roughly −1..1) for each family. */
function silhouette(p: CharmParams): Pt[] {
  const polar = (r: (t: number) => number, sigmaDeg: number) => {
    const rs = blur(Array.from({ length: N }, (_, i) => r((i / N) * TAU - Math.PI / 2)), (N / 360) * sigmaDeg);
    return rs.map((r, i) => {
      const t = (i / N) * TAU - Math.PI / 2;
      return [Math.cos(t) * r, Math.sin(t) * r] as Pt;
    });
  };
  const soft = 1 + p.roundness * 2;
  const n = p.count;

  switch (p.family) {
    case 'blob': {
      // Pebble / bean: a few low-frequency harmonics with seeded phases.
      const rand = seededRandom('blob' + p.seed);
      const h = [2, 3, 4].map((k) => ({ k, a: (0.09 + rand() * 0.12) * p.depth * (k === 2 ? 1.6 : 1) / (k - 1), ph: rand() * TAU }));
      return polar((t) => 1 + h.reduce((s, { k, a, ph }) => s + a * Math.cos(k * t + ph), 0), 4 * soft);
    }
    case 'flower':
      // Round petals that meet in soft dips (like the blue flower and clovers).
      return polar((t) => 0.62 + 0.38 * Math.pow(Math.abs(Math.cos((n * t) / 2)), 0.5 + (1 - p.depth)), 3 * soft);
    case 'scallop':
      // Badge / sunflower: many shallow round bumps.
      return polar((t) => 0.9 + 0.1 * (0.6 + 0.4 * p.depth) * Math.abs(Math.cos((n * t) / 2)) ** 0.6, 1.2 * soft);
    case 'sparkle': {
      // Sparkle: |x|^q + |y|^q = 1 with q < 1 gives curved, concave sides; n points.
      const q = 0.68 - 0.14 * p.depth; // lower = thinner arms (kept chunky so tips stay soft)
      return polar((t) => {
        const u = ((t + Math.PI / 2) * n) / 4; // n points, one pointing up
        const c = Math.abs(Math.cos(u)), sn = Math.abs(Math.sin(u));
        return Math.pow(Math.pow(c, q) + Math.pow(sn, q), -1 / q);
      }, 2.2 * soft);
    }
    case 'star': {
      // Soft star: straight-sided points, then rounded by the blur.
      const inner = 0.62 - 0.17 * p.depth;
      return polar((t) => {
        const fr = (((t + Math.PI / 2) * n) / TAU) % 1; // 0 at a point
        const tri = Math.abs(fr - 0.5) * 2; // 1 at a point, 0 between
        return inner + (1 - inner) * tri;
      }, 4.5 * soft);
    }
    case 'wave': {
      // Wavy-edged slab (the orange squiggle): straight top/bottom, wavy sides.
      const pts: Pt[] = [];
      const w = 0.72, h = 1, amp = 0.08 + 0.08 * p.depth, waves = Math.max(2, Math.round(n / 2));
      const steps = 120;
      for (let i = 0; i <= steps; i++) pts.push([-w + (2 * w * i) / steps, -h]);
      for (let i = 0; i <= steps; i++) { const y = -h + (2 * h * i) / steps; pts.push([w + amp * Math.sin((y + 1) * Math.PI * waves), y]); }
      for (let i = 0; i <= steps; i++) pts.push([w - (2 * w * i) / steps, h]);
      for (let i = 0; i <= steps; i++) { const y = h - (2 * h * i) / steps; pts.push([-w + amp * Math.sin((y + 1) * Math.PI * waves), y]); }
      return blurPoly(resample(pts, N), 14 * soft);
    }
    case 'tulip': {
      // Tulip: a U-shaped cup whose top has three soft petal tips and two V cuts.
      const pts: Pt[] = [];
      const w = 0.8, cut = 0.22 + 0.25 * p.depth;
      for (let i = 0; i <= 180; i++) { const a = Math.PI * (i / 180); pts.push([w * Math.cos(a), 0.1 + 0.9 * Math.sin(a)]); } // bowl, right → left
      const top = -0.9;
      pts.push([-w, top], [-w * 0.45, top + cut], [0, top - 0.05], [w * 0.45, top + cut], [w, top]);
      return blurPoly(resample(pts, N), 9 * soft);
    }
  }
}

function distToOutline(pt: Pt, outline: Pt[]) {
  let d = Infinity;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(pt[0] - a[0] - t * dx, pt[1] - a[1] - t * dy));
  }
  return d;
}

export const HOLE_R = 1.6; // mm, for a split ring
const HOLE_MARGIN = 1.8; // mm of metal around the hole

/** Highest point on the vertical axis where the hole fits with enough metal around it. */
function placeHole(outline: Pt[], c: Pt): Pt {
  const top = Math.min(...outline.map((p) => p[1]));
  for (let y = top + HOLE_R + HOLE_MARGIN; y < c[1]; y += 0.25) {
    for (const dx of [0, -1, 1, -2, 2, -3, 3]) {
      const pt: Pt = [c[0] + dx, y];
      if (pointInPoly(pt, outline) && distToOutline(pt, outline) >= HOLE_R + HOLE_MARGIN) return pt;
    }
  }
  return c;
}

export function charmGeometry(p: CharmParams) {
  const unit = silhouette(p);
  const xs = unit.map((q) => q[0]);
  const scale = p.size / (Math.max(...xs) - Math.min(...xs));
  const rot = (p.tilt * Math.PI) / 180;
  const pad = 4;
  let outline: Pt[] = unit.map(([x, y]) => [(x * Math.cos(rot) - y * Math.sin(rot)) * scale, (x * Math.sin(rot) + y * Math.cos(rot)) * scale]);
  const minX = Math.min(...outline.map((q) => q[0])), minY = Math.min(...outline.map((q) => q[1]));
  outline = outline.map(([x, y]) => [x - minX + pad, y - minY + pad]);
  const width = Math.max(...outline.map((q) => q[0])) + pad;
  const height = Math.max(...outline.map((q) => q[1])) + pad;
  const c = centroid(outline);
  const hole = placeHole(outline, c);
  return { outline, hole, width, height, center: c };
}

export function charmSvg(p: CharmParams, caption = ''): { svg: string; outline: Pt[] } {
  const { outline, hole, width, height, center } = charmGeometry(p);
  const engrave: string[] = [];
  if (p.texture !== 'none') {
    // Texture stays 1.5 mm inside the edge and clear of the hole.
    const inset: Poly = outline
      .filter((_, i) => i % 4 === 0)
      .map(([x, y]) => {
        const dx = x - center[0], dy = y - center[1], d = Math.hypot(dx, dy) || 1;
        return [x - (dx / d) * 1.5, y - (dy / d) * 1.5];
      });
    const holeGuard: Poly = Array.from({ length: 24 }, (_, i) => [hole[0] + Math.cos((i / 24) * TAU) * (HOLE_R + 1.2), hole[1] + Math.sin((i / 24) * TAU) * (HOLE_R + 1.2)]);
    engrave.push(...textureElements(p.texture, inset, [holeGuard], seededRandom('charm-texture' + p.seed)));
  }
  const svg = svgDocument(width, height, [
    { id: 'cut', elements: [`<path d="${pathD(outline, true)}"/>`, `<circle cx="${f(hole[0])}" cy="${f(hole[1])}" r="${HOLE_R}"/>`] },
    { id: 'engrave', elements: engrave },
  ], `Invisible Thread — charm${caption ? ': ' + caption.replace(/[<&]/g, '') : ''}`);
  return { svg, outline };
}

// ---------------- choosing parameters from a route (deterministic; Claude can override) ----------------

const FAMILY_NAME: Record<CharmFamily, string> = {
  blob: 'pebble', flower: 'flower', scallop: 'scalloped badge', sparkle: 'sparkle', star: 'soft star', wave: 'wavy slab', tulip: 'tulip',
};

/** Families each artwork style can become (first = default). */
const FAMILIES_FOR_STYLE: Record<ShapeStyle, CharmFamily[]> = {
  geometric: ['star', 'sparkle'],
  organic: ['blob', 'wave', 'flower'],
  textile: ['scallop', 'wave'],
  figurative: ['flower', 'tulip', 'blob'],
};
/** The visitor's themes pick among them, in order of importance. */
const FAMILY_FOR_THEME: Record<string, CharmFamily> = {
  water: 'wave', music: 'wave', time: 'wave', language: 'wave',
  night: 'sparkle', light: 'scallop', color: 'scallop',
  nature: 'flower', play: 'flower', portrait: 'flower',
  home: 'tulip', body: 'blob', everyday: 'blob',
  geometry: 'star', city: 'star', machine: 'sparkle',
};

/** The artworks' style limits the options; the visitor's own themes choose among them. */
function familyFor(style: ShapeStyle, themes: string[], count: number): CharmFamily {
  const options = FAMILIES_FOR_STYLE[style];
  for (const t of themes) {
    const fam = FAMILY_FOR_THEME[t];
    if (fam && options.includes(fam)) return fam === 'star' && count >= 7 ? 'sparkle' : fam;
  }
  return options[0];
}

export function charmParamsFromRoute(stops: RouteStop[], artworks: Map<string, Artwork>, opts: { wish?: string | null; seed: string; themes?: string[] }): CharmParams {
  const done = stops.filter((s) => s.status === 'completed');
  const works = done.map((s) => artworks.get(s.artworkId)).filter((a): a is Artwork => !!a);
  const styleCount = new Map<ShapeStyle, number>();
  works.forEach((a) => styleCount.set(a.shapeStyle, (styleCount.get(a.shapeStyle) ?? 0) + 1));
  const dominant = [...styleCount.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 'organic';
  const themeCount = new Map<string, number>();
  works.forEach((a) => a.tags.themes.forEach((t) => themeCount.set(t, (themeCount.get(t) ?? 0) + 1)));
  const themes = [...(opts.themes ?? []), ...[...themeCount.entries()].sort((a, b) => b[1] - a[1]).slice(0, 2).map(([t]) => t)];
  const count = Math.max(4, Math.min(8, done.length || 5));
  const family = familyFor(dominant, themes, count);
  const avgMatch = done.length ? done.reduce((s, x) => s + (x.matchStrength ?? 0.6), 0) / done.length : 0.6;
  const best = [...done].sort((a, b) => (b.matchStrength ?? 0) - (a.matchStrength ?? 0))[0];
  const bestWork = best ? artworks.get(best.artworkId) : undefined;
  const wish = (opts.wish ?? '').toLowerCase();
  const wishHash = [...wish].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);
  const seedNum = [...opts.seed].reduce((h, ch) => (h * 33 + ch.charCodeAt(0)) >>> 0, 5381);
  return {
    family,
    count: family === 'scallop' ? count * 2 : family === 'sparkle' ? (count >= 7 ? 8 : 4) : family === 'star' ? 5 : family === 'wave' ? Math.max(2, Math.round(count / 2)) : count,
    depth: Math.max(0.3, Math.min(1, avgMatch)),
    roundness: 0.4,
    size: 34,
    tilt: wish ? (wishHash % 25) - 12 : 0,
    seed: seedNum % 10000,
    texture: bestWork ? textureFor(bestWork) : 'none',
    textureFrom: bestWork?.id ?? null,
  };
}

const STYLE_WORDS: Record<CharmFamily, string> = {
  blob: 'soft, organic forms', flower: 'figures and growing things', scallop: 'woven and layered pieces', sparkle: 'sharp, structured works',
  star: 'structured, geometric works', wave: 'flowing, rhythmic pieces', tulip: 'figures and living things',
};

const COUNT_WORD: Record<CharmFamily, string> = { blob: '', flower: 'petals', scallop: 'scallops', sparkle: 'points', star: 'points', wave: 'waves on each side', tulip: '' };

export function charmCaption(p: CharmParams, artworks: Map<string, Artwork>, stops: RouteStop[], wish?: string | null): string {
  const done = stops.filter((s) => s.status === 'completed').length;
  const from = p.textureFrom ? artworks.get(p.textureFrom) : undefined;
  const shape = `A ${FAMILY_NAME[p.family]}${COUNT_WORD[p.family] ? ` with ${p.count} ${COUNT_WORD[p.family]}` : ''}`;
  const kinds = [...new Set(stops.filter((s) => s.status === 'completed').map((s) => artworks.get(s.artworkId)?.shapeStyle).filter(Boolean))];
  const why = `shaped by the ${done} works you stood in front of${kinds.length ? `, mostly ${STYLE_WORDS[p.family]}` : ''}`;
  const short = (t: string, n: number) => (t.length > n ? t.slice(0, t.lastIndexOf(' ', n)) + '…' : t);
  const surface = from ? ` Its engraved surface borrows the texture we gave ${short(from.title, 40)} by ${short(from.artist, 30)}, your closest match.` : '';
  const tilt = wish ? ` Your wish for “${wish}” gives it its tilt.` : '';
  return `${shape}, ${why}.${surface}${tilt}`;
}

export function buildCharm(stops: RouteStop[], artworks: Map<string, Artwork>, opts: { wish?: string | null; seed: string; sharedStops?: SharedStop[]; themes?: string[] }): Charm {
  const params = charmParamsFromRoute(stops, artworks, opts);
  const caption = charmCaption(params, artworks, stops, opts.wish);
  const { svg, outline } = charmSvg(params, caption);
  return { params, caption, svg, outline };
}
