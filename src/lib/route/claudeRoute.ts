import { callClaudeJson, imageBlock, type ContentBlock } from '../claude';
import { factsFor, findConnection } from '../data';
import type { Artwork, CalibrationAnswers } from '../types';
import { MAX_STOPS, MIN_STOPS } from './fallback';
import { isWalkingOrder } from './order';
import type { Profile } from './profile';
import { QUESTIONS, answerText } from './questions';
import type { Scored } from './score';

export const ROUTE_SYSTEM = `You design a personal route ("constellation") through The Museum of Modern Art for one visitor, based on their answers to a short creative warm-up called Tuning In.

Rules:
- Choose ${MIN_STOPS}–${MAX_STOPS} works (aim for 7) only from the CANDIDATES list, by id.
- At most one work marked famous. Prefer a diverse range of artists, eras, and kinds of work (painting, photography, design, sculpture…).
- Order the route so it can be walked: highest floor first, then downward. Within a floor, any order.
- Where you can, place works with a DOCUMENTED LINK next to each other.
- personalReason (1–2 sentences, second person) links the work to what this visitor said, drew, or expressed. If they sent a photo of their face or pose, refer only to the mood or gesture ("your stretched-out pose"), never to their appearance, age, gender, ethnicity, or identity. It is interpretation: phrase it as a reading ("this could feel like…", "we see…"), never as fact.
- personalLink (1 sentence) connects each work to the previous stop as interpretation. Empty string for the first stop.
- FACTS: you may only state facts given in a candidate's facts. Never invent artist intent, biography, dates, techniques, history, or what a work depicts beyond its title and description. If unsure, talk about the visitor's answer instead.
- Warm, curious, concise. No exclamation marks. No art-jargon.
- intro: one sentence introducing the thread you found in their answers.`;

export const ROUTE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['intro', 'stops'],
  properties: {
    intro: { type: 'string' },
    stops: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['artworkId', 'personalReason', 'personalLink'],
        properties: {
          artworkId: { type: 'string' },
          personalReason: { type: 'string' },
          personalLink: { type: 'string' },
        },
      },
    },
  },
} as const;

export interface ClaudeRoute {
  intro: string;
  stops: { artworkId: string; personalReason: string; personalLink: string }[];
}

export const CANDIDATE_COUNT = 30;

/** Top matches plus a few wild cards, so Claude can surprise without scanning the whole pool. */
export function pickCandidates(scored: Scored[]): Scored[] {
  const top = scored.slice(0, CANDIDATE_COUNT - 6);
  const rest = scored.slice(CANDIDATE_COUNT - 6);
  const step = Math.max(1, Math.floor(rest.length / 6));
  const wild = rest.filter((_, i) => i % step === 0).slice(0, 6);
  return [...top, ...wild];
}

export function buildRouteRequest(answers: CalibrationAnswers, profile: Profile, candidates: Scored[]): ContentBlock[] {
  const blocks: ContentBlock[] = [];
  const lines = ['VISITOR ANSWERS'];
  for (const q of QUESTIONS) {
    const a = answers[q.id];
    const t = !a || a.skipped ? '(skipped)' : answerText(a) || (a.image ? '(drawing attached)' : '(no text)');
    lines.push(`- ${q.prompt} → ${t}${a?.color ? ` [${a.color.hex}]` : ''}`);
  }
  blocks.push({ type: 'text', text: lines.join('\n') });
  for (const img of profile.images) {
    const b = imageBlock(img.dataUrl);
    if (!b) continue;
    const q = QUESTIONS.find((x) => x.id === img.questionId);
    const what = answers[img.questionId]?.mode ? `their ${answers[img.questionId].mode}` : 'their drawing or tracing';
    blocks.push({ type: 'text', text: `Image for “${q?.title ?? img.questionId}”: ${what}.` }, b);
  }
  const sound = Object.values(answers).find((a) => a.sound)?.sound;
  if (sound) blocks.push({ type: 'text', text: `Their mood as a sound (analyzed on the phone): ${sound.duration.toFixed(1)} s, loudness ${sound.loudness.toFixed(2)}, pitch ${sound.pitch}, variation ${sound.variation.toFixed(2)}.` });
  if (profile.open) blocks.push({ type: 'text', text: 'They said they are open to anything: be adventurous and include at least two surprising picks.' });
  if (profile.focus.length) blocks.push({ type: 'text', text: `They chose to follow these themes: ${profile.focus.join(', ')}. Most stops should connect to them.` });

  const cand = candidates.map(({ artwork: a, match }) =>
    `- id=${a.id} | floor=${a.floor ?? '?'}${a.famous ? ' | famous' : ''} | style=${a.shapeStyle} | themes=${a.tags.themes.join(',') || '-'} | match=${match}\n  facts: ${factsFor(a).slice(0, 420)}`,
  );
  const links: string[] = [];
  for (let i = 0; i < candidates.length; i++)
    for (let j = i + 1; j < candidates.length; j++) {
      const c = findConnection(candidates[i].artwork.id, candidates[j].artwork.id);
      if (c) links.push(`- ${candidates[i].artwork.id} ~ ${candidates[j].artwork.id}: ${c.text}`);
    }
  blocks.push({
    type: 'text',
    text: `CANDIDATES (${candidates.length})\n${cand.join('\n')}\n\nDOCUMENTED LINKS between candidates\n${links.join('\n') || '(none)'}`,
  });
  return blocks;
}

/** Reject anything that breaks the rules; the caller falls back. */
export function validateRoute(r: ClaudeRoute, candidates: Scored[]): string | null {
  const ids = new Map(candidates.map((c) => [c.artwork.id, c.artwork]));
  if (!r || !Array.isArray(r.stops)) return 'no stops';
  if (r.stops.length < MIN_STOPS || r.stops.length > MAX_STOPS) return `bad length ${r.stops.length}`;
  const seen = new Set<string>();
  const works: Artwork[] = [];
  for (const s of r.stops) {
    const a = ids.get(s.artworkId);
    if (!a) return `unknown id ${s.artworkId}`;
    if (seen.has(s.artworkId)) return `duplicate ${s.artworkId}`;
    if (!s.personalReason?.trim()) return 'empty reason';
    seen.add(s.artworkId);
    works.push(a);
  }
  if (works.filter((a) => a.famous).length > 1) return 'more than one famous work';
  const artistIds = works.flatMap((a) => a.artists.map((p) => p.id));
  if (new Set(artistIds).size !== artistIds.length) return 'repeated artist';
  if (!isWalkingOrder(works)) return 'not in floor order';
  return null;
}

export async function claudeRoute(answers: CalibrationAnswers, profile: Profile, candidates: Scored[]): Promise<ClaudeRoute> {
  const result = await callClaudeJson<ClaudeRoute>({
    system: ROUTE_SYSTEM,
    content: buildRouteRequest(answers, profile, candidates),
    schema: ROUTE_SCHEMA,
  });
  const problem = validateRoute(result, candidates);
  if (problem) throw new Error(`Invalid route from Claude: ${problem}`);
  return result;
}
