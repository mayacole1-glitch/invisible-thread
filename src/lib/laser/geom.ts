/** Small, dependency-free geometry helpers for laser output (all units mm). */

export type Pt = [number, number];
export type Poly = Pt[];

export function seededRandom(seed: string | number) {
  let h = 1779033703 ^ String(seed).length;
  for (const c of String(seed)) h = Math.imul(h ^ c.charCodeAt(0), 3432918353), (h = (h << 13) | (h >>> 19));
  let a = h >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const f = (n: number) => (Math.round(n * 1000) / 1000).toString();

export function pathD(pts: Pt[], closed = false) {
  if (!pts.length) return '';
  return 'M' + pts.map(([x, y]) => `${f(x)} ${f(y)}`).join('L') + (closed ? 'Z' : '');
}

export function pointInPoly([x, y]: Pt, poly: Poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Parameter intervals [t0,t1] ⊂ [0,1] where segment a→b is inside poly. Works for any simple polygon. */
export function segmentInside(a: Pt, b: Pt, poly: Poly): [number, number][] {
  const ts: number[] = [0, 1];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x1, y1] = poly[j], [x2, y2] = poly[i];
    const ex = x2 - x1, ey = y2 - y1;
    const den = dx * ey - dy * ex;
    if (Math.abs(den) < 1e-12) continue;
    const t = ((x1 - a[0]) * ey - (y1 - a[1]) * ex) / den;
    const u = ((x1 - a[0]) * dy - (y1 - a[1]) * dx) / den;
    if (t > 0 && t < 1 && u >= 0 && u <= 1) ts.push(t);
  }
  ts.sort((p, q) => p - q);
  const out: [number, number][] = [];
  for (let k = 0; k < ts.length - 1; k++) {
    const m = (ts[k] + ts[k + 1]) / 2;
    if (ts[k + 1] - ts[k] > 1e-6 && pointInPoly([a[0] + dx * m, a[1] + dy * m], poly)) out.push([ts[k], ts[k + 1]]);
  }
  return out;
}

/** Intervals inside `keep` but outside every polygon in `cover`. */
export function clipSegment(a: Pt, b: Pt, keep: Poly, cover: Poly[]): [Pt, Pt][] {
  let spans = segmentInside(a, b, keep);
  for (const c of cover) {
    const holes = segmentInside(a, b, c);
    spans = spans.flatMap(([s, e]) => {
      let parts: [number, number][] = [[s, e]];
      for (const [hs, he] of holes) {
        parts = parts.flatMap(([ps, pe]) => {
          if (he <= ps || hs >= pe) return [[ps, pe]];
          const r: [number, number][] = [];
          if (hs > ps) r.push([ps, hs]);
          if (he < pe) r.push([he, pe]);
          return r;
        });
      }
      return parts;
    });
  }
  const lerp = (t: number): Pt => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  return spans.filter(([s, e]) => e - s > 1e-3).map(([s, e]) => [lerp(s), lerp(e)]);
}

export function bbox(poly: Poly) {
  const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

export function centroid(poly: Poly): Pt {
  const n = poly.length;
  return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
}

export function transform(poly: Poly, [cx, cy]: Pt, rot: number, scale = 1): Poly {
  const c = Math.cos(rot), s = Math.sin(rot);
  return poly.map(([x, y]) => [cx + (x * c - y * s) * scale, cy + (x * s + y * c) * scale]);
}
