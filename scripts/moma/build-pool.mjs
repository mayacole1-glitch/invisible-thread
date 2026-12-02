#!/usr/bin/env node
/**
 * Build the app's route pool (src/data/pool.json) from:
 *   data/moma/artworks.json     on-view works from the MoMA API (scripts/moma/fetch.mjs)
 *   data/moma/exhibitions.json  their exhibition history
 *   data/curated.json           team picks + verified floors/fact cards (always included)
 *
 * The rest of the pool is filled with a deterministic, diverse selection:
 * one work per artist, a cap per classification, a preference for works with a
 * MoMA description, and only a few very famous works.
 *
 *   node scripts/moma/build-pool.mjs
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = async (p) => JSON.parse(await fs.readFile(path.join(ROOT, p), 'utf8'));

const { meta, artworks: all } = await read('data/moma/artworks.json');
const { exhibitions } = await read('data/moma/exhibitions.json');
const curated = await read('data/curated.json');

// "Famous" proxy: works shown in many exhibitions. Routes allow at most one.
const FAMOUS_EXHIBITIONS = 15;

// Visitor-facing classifications only (skip archives, periodicals, notebooks…).
const ROUTE_CLASSES = new Set([
  'Painting', 'Sculpture', 'Photograph', 'Design', 'Drawing', 'Print', 'Installation',
  'Moving Image', 'Video', 'Media', 'Architecture', 'Collage', 'Multiple', 'Textile', 'Performance',
]);

// MoMA's collection galleries are arranged chronologically (since the 2019 rehang):
// floor 5 ≈ 1880s–1940s, floor 4 ≈ 1940s–1970s, floor 2 ≈ 1970s–now.
// Used only when no verified or recorded floor exists, and labeled "estimated".
function estimateFloor(year) {
  if (!year) return null;
  if (year < 1940) return 5;
  if (year < 1970) return 4;
  return 2;
}

// ---- tags (descriptive keywords; materials come straight from the medium) ----
const MATERIALS = {
  'oil paint': /\boil\b/i, acrylic: /\bacrylic\b/i, watercolor: /\b(watercolou?r|gouache)\b/i, ink: /\bink\b/i,
  pencil: /\b(pencil|graphite)\b/i, charcoal: /\bcharcoal\b/i, crayon: /\b(crayon|pastel)\b/i,
  paper: /\b(paper|cardboard)\b/i,
  'photographic print': /\b(gelatin silver|chromogenic|inkjet print|pigmented inkjet|albumen|dye transfer|daguerreotype|cibachrome|photograph)/i,
  bronze: /\bbronze\b/i, metal: /\b(steel|iron|aluminum|aluminium|metal|brass|copper|tin)\b/i,
  wood: /\b(wood|plywood|oak|walnut|birch|beech)\b/i,
  plastic: /\b(plastic|polyester|fiberglass|vinyl|polyurethane|abs|polypropylene|plexiglas)\b/i, glass: /\bglass\b/i,
  stone: /\b(marble|stone|granite)\b/i, ceramic: /\b(ceramic|porcelain|earthenware|stoneware|clay)\b/i,
  textile: /\b(wool|cotton|silk|linen|textile|thread|yarn|felt|fabric|burlap)\b/i,
  'screenprint': /\b(silkscreen|screenprint)/i,
  video: /\b(video|film|16mm|35mm)\b/i, sound: /\b(sound|audio)\b/i, light: /\b(neon|fluorescent|light bulbs?|led)\b/i,
  collage: /\b(collage|cut-and-pasted|pasted)\b/i,
};
const THEMES = {
  water: /\b(sea|ocean|water|river|lake|pond|wave|rain|bath|swim|pier|harbor|beach)/i,
  night: /\b(night|moon|star|dark|evening)/i,
  city: /\b(city|street|new york|paris|berlin|tokyo|building|skyscraper|subway|bridge|urban)/i,
  body: /\b(body|back|nude|bather|dancer|dance|hand|torso)/i,
  portrait: /\b(portrait|self-portrait|head|face|woman|man|girl|boy|mother|child|family)\b/i,
  nature: /\b(tree|forest|garden|flower|landscape|field|mountain|leaf|leaves|bird|animal|horse|dog|cat|fish)/i,
  light: /\b(light|sun|sunlight|shadow|bright|glow)/i,
  home: /\b(house|home|room|interior|chair|table|bed|kitchen|lamp|window)/i,
  machine: /\b(machine|engine|car|automobile|airplane|train|radio|computer|television|robot)/i,
  music: /\b(music|song|jazz|piano|guitar|sound|rhythm|boogie)/i,
  play: /\b(game|toy|play|circus|clown|carnival|party)/i,
  time: /\b(time|clock|memory|history|day|hour)/i,
  geometry: /\b(composition|grid|square|circle|triangle|line|geometric|architectonic|construction|abstract)/i,
  color: /\b(red|blue|yellow|green|pink|orange|black|white|gold|color|colour)/i,
  language: /\b(word|letter|text|alphabet|sign|map|flag|book)/i,
  everyday: /\b(chair|cup|vase|bottle|bowl|lamp|kettle|telephone|soup|can)\b/i,
};
const FORMS = {
  grid: /grid|square|checker|composition with/i, circle: /circle|disk|round|sphere|target|sun/i,
  line: /\bline|stripe|zip/i, figure: /figure|woman|man|girl|boy|bather|dancer|portrait|head|back \(/i,
  curve: /curve|wave|spiral|organic|shell/i, flat: /flag|map|poster|print/i,
};
const pick = (dict, text) => Object.entries(dict).filter(([, re]) => re.test(text)).map(([k]) => k);

function shapeStyleFor(a, materials) {
  const text = `${a.title} ${a.medium} ${a.description ?? ''}`;
  if (materials.includes('textile')) return 'textile';
  if (/portrait|woman|man\b|girl|boy|figure|bather|dancer|self|head|face|mother|child|the back/i.test(text)) return 'figurative';
  if (['Architecture', 'Design'].includes(a.classification)) return 'geometric';
  if (/composition|grid|square|line|geometric|architectonic|construction|counter-|abstract|circle/i.test(text)) return 'geometric';
  return 'organic';
}

function toPoolArtwork(a, cur = {}) {
  const text = `${a.title} ${a.description ?? ''}`;
  const materials = cur.materials ?? pick(MATERIALS, a.medium);
  const recordedFloor = a.gallery?.floor ?? null;
  const floor = cur.floor ?? recordedFloor ?? estimateFloor(a.dateBegin);
  const floorSource = cur.floor != null
    ? (cur.floorVerified ? 'verified' : 'curated')
    : recordedFloor != null ? (a.gallery.status === 'current' ? 'moma-current' : 'moma-last-known') : 'estimated';
  return {
    id: a.id,
    objectID: a.objectID,
    title: a.title,
    artist: a.artists.map((p) => p.name).join(', ') || 'Unknown',
    artists: a.artists,
    date: a.date,
    dateBegin: a.dateBegin,
    medium: a.medium,
    classification: a.classification,
    department: a.department,
    description: a.description,
    floor,
    floorSource,
    gallery: cur.gallery ?? (a.gallery?.room ? `${a.gallery.room}${a.gallery.name ? ', ' + a.gallery.name : ''}` : null),
    factCard: cur.factCard ?? null,
    tags: {
      themes: cur.themes ?? pick(THEMES, text),
      materials,
      forms: cur.forms ?? pick(FORMS, `${text} ${a.medium}`),
      colors: cur.colors ?? [],
    },
    shapeStyle: cur.shapeStyle ?? shapeStyleFor(a, materials),
    famous: cur.famous ?? a.exhibitionCount >= FAMOUS_EXHIBITIONS,
    exhibitionIds: a.exhibitionIds,
    momaUrl: a.momaUrl,
    curated: !!cur.objectID,
  };
}

// ---- selection ----
const byObject = new Map(all.map((a) => [a.objectID, a]));
const exclude = new Set(curated.exclude ?? []);
const pool = [];
const usedArtists = new Set();
const perClass = new Map();

for (const cur of curated.works ?? []) {
  const a = byObject.get(cur.objectID);
  if (!a) { console.warn(`curated objectID ${cur.objectID} is not in the on-view data; skipped`); continue; }
  pool.push(toPoolArtwork(a, cur));
  a.artists.forEach((p) => usedArtists.add(p.id));
  perClass.set(a.classification, (perClass.get(a.classification) ?? 0) + 1);
}

// Stable pseudo-random order so the pool is the same on every build.
const hash = (n) => { let x = n * 2654435761 % 4294967296; x ^= x >>> 16; return x; };
const candidates = all
  .filter((a) => !exclude.has(a.objectID) && ROUTE_CLASSES.has(a.classification) && a.artists.length && a.title)
  .filter((a) => !pool.some((p) => p.objectID === a.objectID))
  .map((a) => ({ a, score: (a.description ? 2 : 0) + (a.curatorApproved ? 1 : 0) + (a.dateBegin ? 1 : 0) + (hash(a.objectID) % 1000) / 1000 }))
  .sort((x, y) => y.score - x.score);

let famousCount = pool.filter((p) => p.famous).length;
const MAX_FAMOUS_IN_POOL = 8;
const cap = curated.maxPerClassification ?? 14;
for (const { a } of candidates) {
  if (pool.length >= (curated.poolSize ?? 80)) break;
  if (a.artists.some((p) => usedArtists.has(p.id))) continue;
  if ((perClass.get(a.classification) ?? 0) >= cap) continue;
  const famous = a.exhibitionCount >= FAMOUS_EXHIBITIONS;
  if (famous && famousCount >= MAX_FAMOUS_IN_POOL) continue;
  pool.push(toPoolArtwork(a));
  a.artists.forEach((p) => usedArtists.add(p.id));
  perClass.set(a.classification, (perClass.get(a.classification) ?? 0) + 1);
  if (famous) famousCount++;
}

// Add a few famous anchors (at most one will be used per route).
for (const a of [...all].sort((x, y) => y.exhibitionCount - x.exhibitionCount)) {
  if (famousCount >= MAX_FAMOUS_IN_POOL) break;
  if (exclude.has(a.objectID) || pool.some((p) => p.objectID === a.objectID)) continue;
  if (!ROUTE_CLASSES.has(a.classification) || a.artists.some((p) => usedArtists.has(p.id))) continue;
  pool.push(toPoolArtwork(a));
  a.artists.forEach((p) => usedArtists.add(p.id));
  famousCount++;
}

const usedEx = new Set(pool.flatMap((p) => p.exhibitionIds));
const exOut = exhibitions.filter((e) => usedEx.has(e.id)).map(({ id, title, dates, objectCount }) => ({ id, title, dates, objectCount }));

const out = {
  meta: { ...meta, builtAt: new Date().toISOString(), poolSize: pool.length },
  artworks: pool,
  exhibitions: exOut,
};
await fs.writeFile(path.join(ROOT, 'src/data/pool.json'), JSON.stringify(out, null, 1));

const count = (f) => Object.entries(pool.reduce((m, p) => ((m[f(p)] = (m[f(p)] ?? 0) + 1), m), {}));
console.log(`Pool: ${pool.length} works (${pool.filter((p) => p.curated).length} curated, ${famousCount} famous), ${exOut.length} exhibitions`);
console.log('  by class:', count((p) => p.classification).map(([k, v]) => `${k} ${v}`).join(', '));
console.log('  by floor:', count((p) => `${p.floor}/${p.floorSource}`).map(([k, v]) => `${k} ${v}`).join(', '));
console.log('  by shape:', count((p) => p.shapeStyle).map(([k, v]) => `${k} ${v}`).join(', '));
