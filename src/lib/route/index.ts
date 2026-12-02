import { artworks, getArtwork } from '../data';
import { ClaudeUnavailable } from '../claude';
import { isDemo } from '../config';
import type { CalibrationAnswers, RouteStop } from '../types';
import { claudeRoute, pickCandidates } from './claudeRoute';
import { fallbackRoute, toStops } from './fallback';
import { buildProfile, type Profile } from './profile';
import { scoreAll } from './score';

export interface RouteResult {
  stops: RouteStop[];
  intro: string;
  source: 'claude' | 'fallback' | 'demo';
  profile: Profile;
  error?: string;
}

/**
 * answers → profile → score the pool → Claude picks and explains (validated)
 *        ↘ on any error, timeout, or demo mode: deterministic diverse route
 */
export async function generateRoute(answers: CalibrationAnswers, seed: string): Promise<RouteResult> {
  const profile = buildProfile(answers);
  const scored = scoreAll(artworks, profile, seed);
  const candidates = pickCandidates(scored);

  try {
    const r = await claudeRoute(answers, profile, candidates);
    const works = r.stops.map((s) => getArtwork(s.artworkId)!);
    const reasons = new Map(r.stops.map((s) => [s.artworkId, s.personalReason]));
    const links = new Map(r.stops.filter((s) => s.personalLink).map((s) => [s.artworkId, s.personalLink]));
    const match = new Map(scored.map((s) => [s.artwork.id, s.match]));
    return { stops: toStops(works, reasons, links, match), intro: r.intro, source: 'claude', profile };
  } catch (e) {
    const fb = fallbackRoute(scored, profile);
    return {
      ...fb,
      source: isDemo() ? 'demo' : 'fallback',
      profile,
      error: e instanceof ClaudeUnavailable ? undefined : String(e),
    };
  }
}
