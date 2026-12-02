import type { ShapeStyle } from '../types';

/**
 * Visitor words → artwork themes. Must use the same theme names as
 * scripts/moma/build-pool.mjs (THEMES). These are interpretive tags, not facts.
 */
export const THEME_WORDS: Record<string, string[]> = {
  water: ['water', 'sea', 'ocean', 'river', 'lake', 'rain', 'wave', 'swim', 'beach', 'blue', 'fluid', 'flow', 'calm', 'float'],
  night: ['night', 'moon', 'star', 'stars', 'dark', 'dream', 'dreamy', 'sleep', 'quiet', 'mystery', 'mysterious'],
  city: ['city', 'street', 'busy', 'crowd', 'urban', 'subway', 'building', 'noise', 'fast', 'traffic'],
  body: ['body', 'dance', 'move', 'movement', 'stretch', 'touch', 'skin', 'pose', 'physical', 'curl'],
  portrait: ['face', 'people', 'person', 'friend', 'family', 'human', 'me', 'myself', 'smile', 'grin', 'eyes', 'honest'],
  nature: ['nature', 'tree', 'forest', 'garden', 'flower', 'green', 'grow', 'wild', 'leaf', 'animal', 'bird', 'mountain', 'outside', 'earth'],
  light: ['light', 'sun', 'sunny', 'bright', 'glow', 'warm', 'golden', 'yellow', 'shine', 'shiny', 'sparkle'],
  home: ['home', 'cozy', 'cosy', 'room', 'bed', 'kitchen', 'safe', 'soft', 'blanket', 'comfortable', 'window'],
  machine: ['machine', 'robot', 'tech', 'computer', 'car', 'engine', 'future', 'fast', 'efficient'],
  music: ['music', 'song', 'sound', 'hum', 'whistle', 'rhythm', 'beat', 'loud', 'sing', 'jazz'],
  play: ['play', 'fun', 'playful', 'silly', 'game', 'toy', 'joy', 'joyful', 'funny', 'weird', 'chaotic', 'chaos'],
  time: ['time', 'slow', 'slower', 'patient', 'memory', 'old', 'past', 'forever', 'lose track'],
  geometry: ['order', 'ordered', 'organized', 'simple', 'clean', 'clear', 'precise', 'structure', 'grid', 'shape', 'shapes', 'line', 'lines'],
  color: ['color', 'colour', 'colorful', 'colourful', 'vivid', 'bright', 'pink', 'red', 'rainbow'],
  language: ['words', 'word', 'story', 'stories', 'read', 'book', 'letter', 'sign', 'message', 'map'],
  everyday: ['everyday', 'ordinary', 'normal', 'useful', 'practical', 'object', 'things', 'stuff', 'simple'],
};

/** Visitor words → shape style bias (used for selection and the charm). */
export const STYLE_WORDS: Record<ShapeStyle, string[]> = {
  geometric: ['ordered', 'order', 'organized', 'clear', 'clean', 'precise', 'simple', 'sharp', 'structured', 'efficient', 'logical', 'straight', 'whistle'],
  organic: ['soft', 'softer', 'gentle', 'calm', 'slow', 'slower', 'wild', 'free', 'natural', 'flowing', 'fluid', 'dreamy', 'curl', 'hum', 'messy'],
  textile: ['connected', 'together', 'cozy', 'cosy', 'warm', 'woven', 'handmade', 'textured', 'tangled', 'held', 'kind', 'kinder', 'tender'],
  figurative: ['human', 'personal', 'honest', 'real', 'alive', 'emotional', 'funny', 'playful', 'expressive', 'grin', 'stretch', 'loud'],
};

const STOP = new Set(['the', 'and', 'a', 'an', 'of', 'to', 'in', 'on', 'is', 'it', 'my', 'i', 'that', 'with', 'for', 'more', 'little', 'like', 'just', 'be', 'would', 'where', 'what', 'this', 'very', 'so', 'place']);

export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z\s'-]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/^'+|'+$/g, ''))
    .filter((w) => w.length > 2 && !STOP.has(w));
}

/** Basic stemming so "softer" matches "soft", "stars" matches "star". */
export function stem(w: string) {
  return w.replace(/(ier|iest)$/, 'y').replace(/(er|est|ness|ly|s)$/, '');
}

// ---- color ----
export function hexToHsl(hex: string): [number, number, number] {
  const n = parseInt(hex.replace('#', ''), 16);
  const r = ((n >> 16) & 255) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

/** Color → mood themes (interpretive). */
export function colorThemes(hex: string): string[] {
  const [h, s, l] = hexToHsl(hex);
  if (l < 0.2) return ['night'];
  if (s < 0.15) return l > 0.8 ? ['light'] : ['geometry', 'city'];
  if (h < 20 || h >= 330) return ['body', 'color'];
  if (h < 50) return ['light', 'home'];
  if (h < 70) return ['light', 'play'];
  if (h < 170) return ['nature'];
  if (h < 250) return ['water', 'night'];
  return ['play', 'color'];
}

export function colorDistance(a: string, b: string): number {
  const [h1, s1, l1] = hexToHsl(a), [h2, s2, l2] = hexToHsl(b);
  const dh = Math.min(Math.abs(h1 - h2), 360 - Math.abs(h1 - h2)) / 180;
  return Math.sqrt(dh * dh + (s1 - s2) ** 2 + (l1 - l2) ** 2);
}
