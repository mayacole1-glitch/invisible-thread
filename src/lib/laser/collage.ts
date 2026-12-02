import { CARD_H, CARD_W } from '../../components/AluminumCard';
import type { Artwork, RouteStop, SharedStop } from '../types';
import { centroid, clipSegment, f, pathD, pointInPoly, seededRandom, transform, type Poly, type Pt } from './geom';
import { svgDocument, type Layer } from './svgdoc';

/**
 * Card back: a black-and-white collage engraved by the fiber laser.
 * Each completed stop adds a torn-paper fragment filled with a texture that
 * stands for the KIND of work (never a reproduction of the image):
 *   photograph → halftone dots       painting → brush strokes
 *   drawing / print → crosshatch     sculpture → contour lines
 *   architecture → plan lines        design → grid
 *   textile → weave                  film / video / media → scanlines
 * Later fragments overlap earlier ones, like real cut paper. All clipping is
 * done here, so the SVG has no clipPaths (laser software often ignores them).
 */
export type Texture = 'halftone' | 'brush' | 'crosshatch' | 'contour' | 'plan' | 'grid' | 'weave' | 'scanline';

export function textureFor(a: Artwork): Texture {
  if (a.tags.materials.includes('textile') || a.shapeStyle === 'textile') return 'weave';
  switch (a.classification) {
    case 'Photograph': return 'halftone';
    case 'Painting': return 'brush';
    case 'Drawing': case 'Print': case 'Illustrated Book': case 'Collage': return 'crosshatch';
    case 'Sculpture': case 'Installation': case 'Multiple': return 'contour';
    case 'Architecture': return 'plan';
    case 'Design': return 'grid';
    case 'Moving Image': case 'Video': case 'Media': case 'Performance': return 'scanline';
    default: return 'crosshatch';
  }
}

export interface CollageInput {
  stops: RouteStop[];
  artworks: Map<string, Artwork>;
  sharedStops?: SharedStop[];
  seed: string;
}

const MARGIN = 7;

/** Torn-paper polygon centred on the origin. */
function tornPiece(rand: () => number, w: number, h: number): Poly {
  const pts: Pt[] = [];
  const edge = (x0: number, y0: number, x1: number, y1: number, nx: number, ny: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const steps = Math.max(4, Math.round(len / 1.4));
    for (let i = 0; i < steps; i++) {
      const t = i / steps;
      const j = (rand() - 0.5) * 1.6 + (rand() < 0.12 ? (rand() - 0.5) * 3 : 0);
      pts.push([x0 + (x1 - x0) * t + nx * j, y0 + (y1 - y0) * t + ny * j]);
    }
  };
  const hw = w / 2, hh = h / 2;
  edge(-hw, -hh, hw, -hh, 0, 1);
  edge(hw, -hh, hw, hh, 1, 0);
  edge(hw, hh, -hw, hh, 0, 1);
  edge(-hw, hh, -hw, -hh, 1, 0);
  return pts;
}

/** Lines across the fragment's bounding circle at a given angle and spacing. */
function parallel(center: Pt, radius: number, angle: number, spacing: number, offset = 0): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  const c = Math.cos(angle), s = Math.sin(angle);
  for (let d = -radius + offset; d <= radius; d += spacing) {
    const mx = center[0] - s * d, my = center[1] + c * d;
    out.push([[mx - c * radius, my - s * radius], [mx + c * radius, my + s * radius]]);
  }
  return out;
}

export function textureElements(tex: Texture, poly: Poly, cover: Poly[], rand: () => number): string[] {
  const center = centroid(poly);
  const radius = Math.max(...poly.map((p) => Math.hypot(p[0] - center[0], p[1] - center[1]))) + 1;
  const visible = (p: Pt) => pointInPoly(p, poly) && !cover.some((c) => pointInPoly(p, c));
  const lines = (segs: [Pt, Pt][]) =>
    segs.flatMap(([a, b]) => clipSegment(a, b, poly, cover)).map(([a, b]) => `<path d="${pathD([a, b])}"/>`);
  const angle = rand() * Math.PI;

  switch (tex) {
    case 'halftone': {
      // Dot screen on a 1.1 mm grid; dot size follows a soft gradient across the piece.
      const out: string[] = [];
      const step = 1.1, c = Math.cos(angle), s = Math.sin(angle);
      const phase = rand() * 6;
      for (let u = -radius; u <= radius; u += step)
        for (let v = -radius; v <= radius; v += step) {
          const p: Pt = [center[0] + u * c - v * s, center[1] + u * s + v * c];
          if (!visible(p)) continue;
          const tone = 0.5 + 0.5 * Math.sin(u / 6 + phase) * Math.cos(v / 9);
          const r = 0.08 + 0.42 * tone;
          if (r > 0.12) out.push(`<circle cx="${f(p[0])}" cy="${f(p[1])}" r="${f(r)}" fill="#000" stroke="none"/>`);
        }
      return out;
    }
    case 'brush': {
      // Short curved strokes in a loose field, like visible brushwork.
      const out: string[] = [];
      for (let i = 0; i < radius * radius * 0.5; i++) {
        const p: Pt = [center[0] + (rand() - 0.5) * 2 * radius, center[1] + (rand() - 0.5) * 2 * radius];
        const a = angle + Math.sin(p[0] / 5) * 0.6 + (rand() - 0.5) * 0.4;
        const len = 2 + rand() * 3.5, bend = (rand() - 0.5) * 1.2;
        const pts: Pt[] = [];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4 - 0.5;
          pts.push([p[0] + Math.cos(a) * len * t - Math.sin(a) * bend * (1 - 4 * t * t), p[1] + Math.sin(a) * len * t + Math.cos(a) * bend * (1 - 4 * t * t)]);
        }
        if (pts.every(visible)) out.push(`<path d="${pathD(pts)}"/>`);
      }
      return out;
    }
    case 'crosshatch':
      return [...lines(parallel(center, radius, angle, 0.9)), ...lines(parallel(center, radius, angle + Math.PI / 2.4, 1.6))];
    case 'scanline':
      return lines(parallel(center, radius, 0, 0.55).filter((_, i) => i % 7 !== 3));
    case 'grid':
      return [...lines(parallel(center, radius, angle, 2.4)), ...lines(parallel(center, radius, angle + Math.PI / 2, 2.4))];
    case 'weave': {
      // Over-under: dashes alternate direction on a checker of cells.
      const out: [Pt, Pt][] = [];
      const cell = 2.2, c = Math.cos(angle), s = Math.sin(angle);
      for (let u = -radius; u < radius; u += cell)
        for (let v = -radius; v < radius; v += cell) {
          const horiz = (Math.round(u / cell) + Math.round(v / cell)) % 2 === 0;
          for (let k = 1; k < 4; k++) {
            const o = (k / 4) * cell;
            const a: Pt = horiz ? [u, v + o] : [u + o, v];
            const b: Pt = horiz ? [u + cell, v + o] : [u + o, v + cell];
            const rot = (p: Pt): Pt => [center[0] + p[0] * c - p[1] * s, center[1] + p[0] * s + p[1] * c];
            out.push([rot(a), rot(b)]);
          }
        }
      return lines(out);
    }
    case 'contour': {
      // Concentric, slightly wobbling rings, like a topographic map of a form.
      const out: string[] = [];
      const ox = (rand() - 0.5) * radius * 0.6, oy = (rand() - 0.5) * radius * 0.6;
      for (let r = 1.2; r < radius * 1.6; r += 1.1) {
        const ring: Pt[] = [];
        for (let k = 0; k <= 72; k++) {
          const t = (k / 72) * Math.PI * 2;
          const w = r * (1 + 0.12 * Math.sin(3 * t + r * 0.3) + 0.06 * Math.cos(5 * t));
          ring.push([center[0] + ox + Math.cos(t) * w, center[1] + oy + Math.sin(t) * w * 0.8]);
        }
        for (let k = 0; k < ring.length - 1; k++) {
          for (const [a, b] of clipSegment(ring[k], ring[k + 1], poly, cover)) out.push(`<path d="${pathD([a, b])}"/>`);
        }
      }
      return out;
    }
    case 'plan': {
      // Nested rectangles and wall lines, like an architectural plan.
      const out: [Pt, Pt][] = [];
      const c = Math.cos(angle), s = Math.sin(angle);
      const rot = (x: number, y: number): Pt => [center[0] + x * c - y * s, center[1] + x * s + y * c];
      for (let i = 0; i < 9; i++) {
        const w = 3 + rand() * radius, h = 3 + rand() * radius;
        const x = (rand() - 0.5) * radius, y = (rand() - 0.5) * radius;
        const corners = [rot(x, y), rot(x + w, y), rot(x + w, y + h), rot(x, y + h)];
        for (let k = 0; k < 4; k++) out.push([corners[k], corners[(k + 1) % 4]]);
      }
      out.push(...parallel(center, radius, angle, 6));
      return lines(out);
    }
  }
}

/** Visible part of a fragment's torn edge (hidden where later fragments cover it). */
function edgeElements(poly: Poly, cover: Poly[]): string[] {
  const out: string[] = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const mid: Pt = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (!cover.some((c) => pointInPoly(mid, c))) out.push(pathD([a, b]));
  }
  return out.length ? [`<path d="${out.join('')}" stroke-width="0.25"/>`] : [];
}

export interface Collage {
  layers: Layer[];
  pieces: { artworkId: string; texture: Texture; poly: Poly; skipped: boolean }[];
}

export function buildCollage({ stops, artworks, sharedStops = [], seed }: CollageInput): Collage {
  const rand = seededRandom('collage:' + seed);
  const usable = stops.filter((s) => s.status !== 'upcoming');
  const n = Math.max(usable.length, 1);
  const innerW = CARD_W - 2 * MARGIN, innerH = CARD_H - 2 * MARGIN;
  // Piece size shrinks as the route grows so the card stays balanced.
  const size = Math.sqrt((innerW * innerH * 1.5) / n);

  const pieces = usable.map((stop, i) => {
    const a = artworks.get(stop.artworkId)!;
    // Golden-angle spiral from the centre keeps pieces spread out but overlapping.
    const t = (i + 0.5) / n;
    const ang = i * 2.39996 + rand() * 0.5;
    const cx = CARD_W / 2 + Math.cos(ang) * Math.sqrt(t) * innerW * 0.36;
    const cy = CARD_H / 2 + Math.sin(ang) * Math.sqrt(t) * innerH * 0.36;
    const w = size * (0.75 + rand() * 0.5), h = size * (0.6 + rand() * 0.5);
    let poly = transform(tornPiece(rand, w, h), [cx, cy], (rand() - 0.5) * 0.7);
    // Keep inside the card margin.
    poly = poly.map(([x, y]) => [Math.min(CARD_W - MARGIN, Math.max(MARGIN, x)), Math.min(CARD_H - MARGIN, Math.max(MARGIN, y))]);
    return { artworkId: stop.artworkId, texture: textureFor(a), poly, skipped: stop.status === 'skipped' };
  });

  const engrave: string[] = [];
  const emboss: string[] = [];
  pieces.forEach((p, i) => {
    const cover = pieces.slice(i + 1).map((q) => q.poly);
    const pr = seededRandom(`${seed}:${p.artworkId}`);
    if (!p.skipped) engrave.push(...textureElements(p.texture, p.poly, cover, pr));
    // Skipped stops stay as empty "dark" pieces: outline only.
    const edges = edgeElements(p.poly, cover);
    engrave.push(...edges);
    // Emboss follows only the visible torn edges, so overlaps read as layered paper.
    emboss.push(...edges.map((e) => e.replace(' stroke-width="0.25"', '')));
  });

  // Shared stops: a short line from that piece toward the card edge, toward the other visitor.
  for (const s of sharedStops) {
    const p = pieces.find((q) => q.artworkId === s.artworkId);
    if (!p) continue;
    const c = centroid(p.poly);
    const rad = (s.angle * Math.PI) / 180;
    // Stop at the card margin.
    const tx = Math.cos(rad) > 0 ? (CARD_W - 3 - c[0]) / Math.cos(rad) : (3 - c[0]) / Math.cos(rad);
    const ty = Math.sin(rad) > 0 ? (CARD_H - 3 - c[1]) / Math.sin(rad) : (3 - c[1]) / Math.sin(rad);
    const t = Math.min(Math.abs(tx), Math.abs(ty));
    const e: Pt = [c[0] + Math.cos(rad) * t, c[1] + Math.sin(rad) * t];
    engrave.push(`<path d="${pathD([c, e])}" stroke-width="0.35"/>`);
  }

  const outline = `<rect x="0" y="0" width="${f(CARD_W)}" height="${f(CARD_H)}" rx="5" ry="5"/>`;
  return {
    pieces,
    layers: [
      { id: 'cut', elements: [outline] },
      { id: 'engrave', elements: engrave },
      { id: 'emboss', elements: emboss },
    ],
  };
}

export function collageSvg(input: CollageInput) {
  return svgDocument(CARD_W, CARD_H, buildCollage(input).layers, 'Invisible Thread — card back (collage)');
}
