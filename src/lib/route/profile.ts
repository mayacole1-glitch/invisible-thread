import type { CalibrationAnswers, ShapeStyle, SoundFeatures } from '../types';
import { STYLE_WORDS, THEME_WORDS, colorThemes, stem, words } from './lexicon';
import { OPEN_TO_ANYTHING, QUESTIONS, answerText } from './questions';

/** What the deterministic engine knows about a visitor. */
export interface Profile {
  themes: Record<string, number>;
  styles: Record<ShapeStyle, number>;
  keywords: string[]; // stems of the visitor's own words, matched against artwork text
  color: string | null;
  wish: string | null;
  images: { questionId: string; dataUrl: string }[];
  focus: string[]; // themes the visitor explicitly chose
  open: boolean; // "open to anything" → more surprising picks
  answered: number;
}

/** Sound → moods (interpretive). */
function soundSignals(s: SoundFeatures): { themes: string[]; style: ShapeStyle } {
  const themes: string[] = ['music'];
  if (s.loudness > 0.6) themes.push('play');
  if (s.loudness < 0.25) themes.push('night', 'time');
  if (s.pitch === 'high') themes.push('light');
  if (s.pitch === 'low') themes.push('water');
  if (s.pitch === 'noisy') themes.push('city', 'machine');
  if (s.variation > 0.5) themes.push('body');
  const style: ShapeStyle = s.pitch === 'noisy' ? 'geometric' : s.loudness > 0.6 ? 'figurative' : s.variation < 0.3 ? 'organic' : 'textile';
  return { themes, style };
}

export function buildProfile(answers: CalibrationAnswers): Profile {
  const p: Profile = {
    themes: {},
    styles: { geometric: 0, organic: 0, textile: 0, figurative: 0 },
    keywords: [],
    color: null,
    wish: null,
    images: [],
    focus: [],
    open: false,
    answered: 0,
  };
  const bump = (theme: string, w: number) => (p.themes[theme] = (p.themes[theme] ?? 0) + w);

  for (const q of QUESTIONS) {
    const a = answers[q.id];
    if (!a || a.skipped) continue;
    p.answered++;
    const text = answerText(a);
    const stems = new Set(words(text).map(stem));
    const has = (list: string[]) => list.some((w) => (w.includes(' ') ? text.toLowerCase().includes(w) : stems.has(stem(w))));

    if ((q.signals.includes('themes') || q.signals.includes('wish')) && q.kind !== 'themes') {
      for (const [theme, list] of Object.entries(THEME_WORDS)) if (has(list)) bump(theme, q.signals.includes('wish') ? 2 : 1);
      p.keywords.push(...stems);
    }
    if (q.signals.includes('style')) {
      for (const [style, list] of Object.entries(STYLE_WORDS) as [ShapeStyle, string[]][]) if (has(list)) p.styles[style] += 1;
    }
    if (q.signals.includes('wish') && a.text) p.wish = a.text.trim().slice(0, 40);

    if (q.signals.includes('color') && a.color) {
      p.color = a.color.hex;
      colorThemes(a.color.hex).forEach((t) => bump(t, 1));
      if (a.color.brightness != null) bump(a.color.brightness < 0.35 ? 'night' : a.color.brightness > 0.7 ? 'light' : 'color', 0.5);
      words(a.color.name ?? '').forEach((w) => p.keywords.push(stem(w)));
    }

    // "Find something unexpected": liking the shapes is a vote for form over subject.
    if (q.id === 'unexpected' && a.choice === 'shapes') {
      bump('geometry', 1.5);
      p.styles.geometric += 1;
    }

    if (q.kind === 'express') {
      if (a.mode === 'pose' || a.mode === 'figure') { bump('body', 1.5); p.styles.figurative += 1; }
      if (a.mode === 'face') { bump('portrait', 1.5); p.styles.figurative += 1; }
      if (a.sound) {
        const s = soundSignals(a.sound);
        s.themes.forEach((t) => bump(t, 1));
        p.styles[s.style] += 1;
      }
    }

    if (q.signals.includes('focus')) {
      if (a.choice === OPEN_TO_ANYTHING) p.open = true;
      for (const t of a.themes ?? []) {
        p.focus.push(t);
        bump(t, 3); // an explicit choice outweighs inferred moods
      }
    }

    if (q.signals.includes('image') && a.image) p.images.push({ questionId: q.id, dataUrl: a.image });
  }
  p.keywords = [...new Set(p.keywords)];
  return p;
}
