import type { Artwork } from '../types';

/**
 * Walking order: top floor down (MoMA visitors typically start high and descend),
 * then by gallery number, then chronologically. Unknown floors go last.
 */
export function walkingOrder(works: Artwork[]): Artwork[] {
  return [...works].sort((a, b) =>
    (b.floor ?? -1) - (a.floor ?? -1) ||
    (a.gallery ?? '').localeCompare(b.gallery ?? '', undefined, { numeric: true }) ||
    (a.dateBegin ?? 9999) - (b.dateBegin ?? 9999),
  );
}

export function isWalkingOrder(works: Artwork[]): boolean {
  for (let i = 1; i < works.length; i++) {
    if ((works[i].floor ?? -1) > (works[i - 1].floor ?? -1)) return false;
  }
  return true;
}
