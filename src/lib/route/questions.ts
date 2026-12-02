import type { Answer } from '../types';

/**
 * The Tuning In questions (final wording from the team). The engine only reads
 * `signals`, so the designed UI can present these however it likes.
 *
 * signals:
 *  - 'themes'  free text / option labels are matched against artwork themes and text
 *  - 'style'   the answer biases the shape style (geometric / organic / textile / figurative)
 *  - 'color'   a color answer (matched to curated artwork colors, and mapped to moods)
 *  - 'image'   a drawing, tracing or photo sent to Claude as an image
 *  - 'wish'    the "a little more ___" word: also drives the charm's tilt and ornament
 *  - 'sound'   loudness/pitch features analyzed on the phone
 *  - 'focus'   explicit theme choice (or "open to anything")
 */
export type Signal = 'themes' | 'style' | 'color' | 'image' | 'wish' | 'sound' | 'focus';

export interface Question {
  id: string;
  title: string; // short interaction name
  prompt: string; // visitor-facing
  action: string; // what the visitor does
  kind: 'color' | 'text' | 'drawing' | 'trace' | 'express' | 'themes';
  signals: Signal[];
  options?: { id: string; label: string }[];
}

/** Themes a visitor can pick in the last question. ids match artwork theme tags. */
export const THEME_OPTIONS = [
  { id: 'nature', label: 'Nature' },
  { id: 'city', label: 'The city' },
  { id: 'portrait', label: 'People & faces' },
  { id: 'body', label: 'Bodies & movement' },
  { id: 'color', label: 'Color' },
  { id: 'geometry', label: 'Shapes & structure' },
  { id: 'everyday', label: 'Everyday objects' },
  { id: 'night', label: 'Night & dreams' },
  { id: 'water', label: 'Water' },
  { id: 'machine', label: 'Machines & the future' },
  { id: 'home', label: 'Home' },
  { id: 'play', label: 'Play' },
];

export const OPEN_TO_ANYTHING = 'open';

export const QUESTIONS: Question[] = [
  {
    id: 'color',
    title: 'Mix a color',
    prompt: 'Make a color that feels like you right now.',
    action: 'Mix a color, adjust its brightness, and give it an optional name.',
    kind: 'color',
    signals: ['color'],
  },
  {
    id: 'wish',
    title: 'Complete a thought',
    prompt: 'I wish everything were a little more ___.',
    action: 'Finish the sentence with a word or an invented expression.',
    kind: 'text',
    signals: ['wish', 'style', 'themes'],
  },
  {
    id: 'atmosphere',
    title: 'Draw an atmosphere',
    prompt: 'Draw the first thing that comes to your mind.',
    action: 'Use a simple canvas to draw. Optionally say what it is.',
    kind: 'drawing',
    signals: ['image', 'themes'],
  },
  {
    id: 'unexpected',
    title: 'Find something unexpected',
    prompt: 'What do you see hiding in this image?',
    action: 'Rotate an abstract image, tap or trace what catches your eye, and name it — or say “I just like the shapes”.',
    kind: 'trace',
    signals: ['image', 'themes', 'style'],
    options: [{ id: 'shapes', label: 'I just like the shapes' }],
  },
  {
    id: 'expression',
    title: 'Express yourself',
    prompt: 'If your mood were a pose, a face, or a sound, what would it be?',
    action: 'Strike a pose, make a face, or record a sound. Or pose a digital figure, or skip.',
    kind: 'express',
    signals: ['image', 'sound', 'themes', 'style'],
  },
  {
    id: 'focus',
    title: 'Pick a theme',
    prompt: 'Are you open to anything, or is there a theme you’d like to follow?',
    action: 'Choose “Open to anything” or pick one or two themes.',
    kind: 'themes',
    signals: ['focus'],
    options: [{ id: OPEN_TO_ANYTHING, label: 'Open to anything' }, ...THEME_OPTIONS],
  },
];

export const questionById = (id: string) => QUESTIONS.find((q) => q.id === id);

/** Human-readable answer, for prompts and fallbacks. */
export function answerText(a: Answer | undefined): string {
  if (!a || a.skipped) return '';
  const parts = [a.text, a.color?.name];
  if (a.themes?.length) parts.push(a.themes.map((t) => THEME_OPTIONS.find((o) => o.id === t)?.label ?? t).join(', '));
  if (a.choice === OPEN_TO_ANYTHING) parts.push('Open to anything');
  return parts.filter(Boolean).join(' ').trim();
}
