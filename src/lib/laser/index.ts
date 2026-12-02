import { artworks } from '../data';
import type { Session } from '../types';
import { buildCharm } from './charm';
import { collageSvg } from './collage';

const artworkMap = new Map(artworks.map((a) => [a.id, a]));

/** Everything the gift-shop laser needs for one card. Deterministic per card. */
export function laserFilesFor(session: Session) {
  const stops = session.route ?? [];
  const wish = session.calibration.wish?.text ?? null;
  const opts = { seed: session.cardId, sharedStops: session.sharedStops };
  const themes = session.calibration.focus?.themes ?? [];
  const charm = buildCharm(stops, artworkMap, { ...opts, wish, themes });
  return {
    collage: collageSvg({ stops, artworks: artworkMap, sharedStops: session.sharedStops, seed: session.cardId }),
    charm,
  };
}

/** For on-screen previews: make hairlines visible and give the metal a fill. */
export function previewSvg(svg: string, metal = true) {
  return svg
    .replace(/<\?xml[^>]*>\s*/, '')
    .replace(/width="[\d.]+mm" height="[\d.]+mm"/, 'width="100%"')
    .replace('fill="none" stroke="#FF0000" stroke-width="0.01"', `fill="${metal ? '#d9dbdc' : 'none'}" stroke="#555" stroke-width="0.3"`)
    .replace(/<g id="emboss"[^>]*>[\s\S]*?<\/g>/, '');
}
