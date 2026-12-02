#!/usr/bin/env node
/**
 * Pull on-view artworks from the MoMA API and write a compact dataset for the app.
 *
 *   MOMA_API_TOKEN=... node scripts/moma/fetch.mjs        (or put it in .env.local)
 *
 * The token is only ever read from the environment; it is never written to the
 * output. Raw API responses are cached in .cache/moma (git-ignored) so re-runs
 * are fast; pass --refresh to re-download.
 *
 * Data: MoMA collection metadata, CC0. Images are NOT licensed for publication,
 * so thumbnails are kept for internal reference only (see README).
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const CACHE = path.join(ROOT, '.cache/moma');
const OUT = path.join(ROOT, 'data/moma');
const API = 'https://api.moma.org/api';
const REFRESH = process.argv.includes('--refresh');
const CONCURRENCY = 4;
const TODAY = new Date().toISOString().slice(0, 10);

async function loadToken() {
  if (process.env.MOMA_API_TOKEN) return process.env.MOMA_API_TOKEN;
  try {
    const env = await fs.readFile(path.join(ROOT, '.env.local'), 'utf8');
    const m = env.match(/^MOMA_API_TOKEN=(.+)$/m);
    if (m) return m[1].trim();
  } catch {}
  throw new Error('Set MOMA_API_TOKEN (environment or .env.local)');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getJson(url, tries = 4) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(180_000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      if (data && data.message === 'An error has occurred.') throw new Error('API error');
      return data;
    } catch (e) {
      if (i >= tries - 1) throw e;
      await sleep(1000 * 2 ** i);
    }
  }
}

async function cached(name, fn) {
  const file = path.join(CACHE, name);
  if (!REFRESH) {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'));
    } catch {}
  }
  const data = await fn();
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(data));
  return data;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let next = 0, done = 0;
  await Promise.all(
    Array.from({ length: n }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i).catch((e) => ({ error: String(e) }));
        if (++done % 100 === 0) console.log(`  ${done}/${items.length}`);
      }
    }),
  );
  return out;
}

const clean = (s) => (s ?? '').replace(/\r\n|\r|\n/g, ' ').replace(/\s+/g, ' ').trim();

// "5th Fl: 502, Lillie P. Bliss" → { floor: 5, room: "502", name: "Lillie P. Bliss" }
const GALLERY_RE = /^(\d)(?:st|nd|rd|th)\s+Fl(?:oor)?\s*[:.,]?\s*(\w+)?\s*[,:-]?\s*(.*)$/i;

function parseGallery(e) {
  const m = clean(e.exhibitionTitle).match(GALLERY_RE);
  if (!m) return null;
  return {
    exhibitionId: e.exhibitionID,
    floor: Number(m[1]),
    room: m[2] ?? null,
    name: clean(m[3]) || null,
    since: e.exhibitionBeginDate || null,
    until: e.exhibitionEndDate || null,
  };
}

function normalize(o) {
  const exhibitions = o.exhibitions?.exhibitions ?? [];
  const galleries = exhibitions.map(parseGallery).filter(Boolean)
    .sort((a, b) => (a.since ?? '').localeCompare(b.since ?? ''));
  const latest = galleries.at(-1) ?? null;
  const gallery = latest && {
    ...latest,
    status: !latest.until || latest.until >= TODAY ? 'current' : 'last-known',
  };
  const artists = (o.persons?.persons ?? [])
    .filter((p) => /artist|designer|architect|photographer|maker|author/i.test(p.role ?? ''))
    .sort((a, b) => (a.displayOrder ?? 0) - (b.displayOrder ?? 0))
    .map((p) => ({ id: p.artistID, name: clean(p.displayName), bio: clean(p.displayDate), role: p.role }));
  if (!artists.length && o.displayName) {
    artists.push({ id: o.artistID, name: clean(o.displayName), bio: clean(o.displayDate), role: o.role });
  }

  return {
    id: `moma-${o.objectID}`,
    objectID: o.objectID,
    objectNumber: o.objectNumber,
    title: clean(o.title),
    artists,
    date: clean(o.dated),
    dateBegin: o.dateBegin || null,
    medium: clean(o.medium),
    dimensions: clean(o.dimensions),
    classification: clean(o.classification),
    department: clean(o.department),
    description: clean(o.description) || null,
    creditLine: clean(o.creditLine),
    curatorApproved: o.curatorApproved === 1,
    gallery,
    // Non-gallery exhibitions only; gallery rotations live in galleryHistory.
    exhibitionIds: exhibitions.filter((e) => !parseGallery(e)).map((e) => e.exhibitionID),
    galleryHistory: galleries.map((g) => g.exhibitionId),
    exhibitionCount: exhibitions.length,
    momaUrl: `https://www.moma.org/collection/works/${o.objectID}`,
    thumbnail: o.thumbnail || null, // internal reference only, not licensed for display
    rights: clean(o.objRightsType) || null,
  };
}

async function main() {
  const token = await loadToken();
  const q = (params) => `${API}/objects?${new URLSearchParams({ token, ...params })}`;

  console.log('1. Finding on-view works…');
  const searches = ['on view', 'floor', 'Gallery'];
  const ids = new Set();
  for (const s of searches) {
    const data = await cached(`search-location-${s.replace(/\W+/g, '_')}.json`, () =>
      getJson(q({ searchtype: 'location', search: s })),
    );
    const on = (data.objects ?? []).filter((o) => o.onView === 1);
    on.forEach((o) => ids.add(o.objectID));
    console.log(`   "${s}": ${data.objects?.length ?? 0} results, ${on.length} on view`);
  }
  console.log(`   ${ids.size} unique on-view works`);

  console.log('2. Fetching full records…');
  const list = [...ids].sort((a, b) => a - b);
  const details = await pool(list, CONCURRENCY, (id) =>
    cached(`objects/${id}.json`, () => getJson(`${API}/objects/${id}?${new URLSearchParams({ token })}`)),
  );

  const artworks = [];
  const exhibitions = new Map();
  let failed = 0;
  for (const d of details) {
    const o = d?.objects?.[0];
    if (!o) { failed++; continue; }
    if (o.onView !== 1) continue;
    for (const e of o.exhibitions?.exhibitions ?? []) {
      if (!exhibitions.has(e.exhibitionID)) {
        exhibitions.set(e.exhibitionID, {
          id: e.exhibitionID,
          title: clean(e.exhibitionTitle),
          dates: clean(e.exhibitionDisplayDate),
          begin: e.exhibitionBeginDate || null,
          end: e.exhibitionEndDate || null,
          department: clean(e.department),
          objectCount: e.objectCount ?? null,
          isGallery: !!parseGallery(e),
        });
      }
    }
    artworks.push(normalize(o));
  }

  // Keep only exhibitions referenced by at least one on-view work.
  const used = new Set(artworks.flatMap((a) => [...a.exhibitionIds, ...a.galleryHistory]));
  const exhibitionsOut = [...exhibitions.values()].filter((e) => used.has(e.id)).sort((a, b) => a.id - b.id);

  await fs.mkdir(OUT, { recursive: true });
  const meta = {
    source: 'The Museum of Modern Art (MoMA) API, collection metadata (CC0). Modified: normalized and filtered to on-view works.',
    fetchedAt: new Date().toISOString(),
    count: artworks.length,
  };
  await fs.writeFile(path.join(OUT, 'artworks.json'), JSON.stringify({ meta, artworks }));
  await fs.writeFile(path.join(OUT, 'exhibitions.json'), JSON.stringify({ meta, exhibitions: exhibitionsOut }));

  const withGallery = artworks.filter((a) => a.gallery);
  console.log(`3. Wrote ${artworks.length} artworks (${failed} failed), ${exhibitionsOut.length} exhibitions`);
  console.log(`   gallery known: ${withGallery.length} (current: ${withGallery.filter((a) => a.gallery.status === 'current').length})`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
