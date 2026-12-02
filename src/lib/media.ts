import type { SoundFeatures } from './types';

/**
 * Media helpers for Tuning In. Everything runs on the phone.
 * - Photos (face/pose) and drawings are shrunk before being sent to Claude.
 * - Sounds are reduced to a few numbers; the recording is never uploaded.
 */

/** Downscale an image file or data URL to a small JPEG data URL. */
export async function shrinkImage(src: File | Blob | string, maxSide = 512, quality = 0.8): Promise<string> {
  const url = typeof src === 'string' ? src : URL.createObjectURL(src);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff'; // drawings with transparency read better on white
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', quality);
  } finally {
    if (typeof src !== 'string') URL.revokeObjectURL(url);
  }
}

/** Analyze a recorded sound: loudness, rough pitch band, and how much it varies. */
export async function analyzeSound(file: Blob): Promise<SoundFeatures> {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  try {
    const buf = await ctx.decodeAudioData(await file.arrayBuffer());
    const data = buf.getChannelData(0);
    const sr = buf.sampleRate;
    const frame = Math.round(sr * 0.05); // 50 ms frames
    const rms: number[] = [];
    const zcr: number[] = [];
    for (let i = 0; i + frame <= data.length; i += frame) {
      let sum = 0, crossings = 0;
      for (let j = i; j < i + frame; j++) {
        sum += data[j] * data[j];
        if (j > i && data[j] >= 0 !== data[j - 1] >= 0) crossings++;
      }
      rms.push(Math.sqrt(sum / frame));
      zcr.push((crossings * sr) / (2 * frame)); // ≈ dominant frequency for tonal sounds
    }
    const voiced = rms.map((r, i) => [r, zcr[i]] as const).filter(([r]) => r > 0.01);
    const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
    const meanRms = mean(voiced.map(([r]) => r));
    const sd = Math.sqrt(mean(voiced.map(([r]) => (r - meanRms) ** 2)));
    const freq = mean(voiced.map(([, z]) => z));
    return {
      duration: buf.duration,
      loudness: Math.min(1, meanRms / 0.25),
      pitch: !voiced.length ? 'low' : freq > 2500 ? 'noisy' : freq > 600 ? 'high' : freq > 220 ? 'mid' : 'low',
      variation: meanRms ? Math.min(1, sd / meanRms) : 0,
    };
  } finally {
    void ctx.close();
  }
}
