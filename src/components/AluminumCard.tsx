import { useId } from 'react';

/**
 * On-screen card: brushed aluminum, 4 × 5 in (101.6 × 127 mm), drawn in mm so
 * the same coordinate system can later feed the laser export.
 * Phase 1: a static preview with a few engraved dot-matrix stars.
 */
export const CARD_W = 101.6;
export const CARD_H = 127;

export interface PreviewStar {
  x: number; // mm
  y: number; // mm
  state: 'completed' | 'upcoming' | 'skipped';
}

interface Props {
  stars?: PreviewStar[];
  label?: string;
}

export function AluminumCard({ stars = [], label = 'Your aluminum card' }: Props) {
  const uid = useId().replace(/:/g, '');
  const brush = `brush-${uid}`;
  const metal = `metal-${uid}`;
  const engrave = `engrave-${uid}`;
  const emboss = `emboss-${uid}`;

  return (
    <svg viewBox={`0 0 ${CARD_W} ${CARD_H}`} role="img" aria-label={label}>
      <defs>
        <linearGradient id={metal} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f4f4f2" />
          <stop offset="0.22" stopColor="#c9cbcc" />
          <stop offset="0.45" stopColor="#eef0f0" />
          <stop offset="0.7" stopColor="#aeb1b3" />
          <stop offset="1" stopColor="#e3e5e5" />
        </linearGradient>
        {/* Horizontal brushed grain */}
        <filter id={brush} x="0" y="0" width="100%" height="100%">
          <feTurbulence type="fractalNoise" baseFrequency="0.02 1.6" numOctaves="2" seed="7" />
          <feColorMatrix type="saturate" values="0" />
          <feComponentTransfer>
            <feFuncA type="linear" slope="0.18" />
          </feComponentTransfer>
          <feComposite in2="SourceGraphic" operator="in" />
        </filter>
        {/* Engraved: dark core with a light lip below */}
        <filter id={engrave} x="-50%" y="-50%" width="200%" height="200%">
          <feOffset dy="0.25" in="SourceAlpha" result="lip" />
          <feFlood floodColor="#fff" floodOpacity="0.8" />
          <feComposite in2="lip" operator="in" result="lipLight" />
          <feMerge>
            <feMergeNode in="lipLight" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
        {/* Embossed relief for the border */}
        <filter id={emboss}>
          <feGaussianBlur in="SourceAlpha" stdDeviation="0.4" result="b" />
          <feSpecularLighting in="b" surfaceScale="2" specularConstant="0.9" specularExponent="18" lightingColor="#fff" result="s">
            <fePointLight x="-40" y="-60" z="80" />
          </feSpecularLighting>
          <feComposite in="s" in2="SourceAlpha" operator="in" result="sl" />
          <feComposite in="SourceGraphic" in2="sl" operator="arithmetic" k1="0" k2="1" k3="0.7" k4="0" />
        </filter>
      </defs>

      <rect width={CARD_W} height={CARD_H} rx="5" fill={`url(#${metal})`} />
      <rect width={CARD_W} height={CARD_H} rx="5" fill="#888" filter={`url(#${brush})`} />
      <rect x="4" y="4" width={CARD_W - 8} height={CARD_H - 8} rx="3" fill="none" stroke="#b9bcbe" strokeWidth="1.2" filter={`url(#${emboss})`} />

      {/* NFC tag hint */}
      <circle cx={CARD_W - 12} cy={CARD_H - 12} r="4" fill="none" stroke="#9a9d9f" strokeWidth="0.3" strokeDasharray="0.6 0.6" />

      <g filter={`url(#${engrave})`}>
        {stars.map((s, i) => (
          <DotStar key={i} {...s} />
        ))}
      </g>
    </svg>
  );
}

/** A star built from laser-style dots (dot matrix). */
function DotStar({ x, y, state }: PreviewStar) {
  const r = 3.2;
  const dots: Array<[number, number]> = [[0, 0]];
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4;
    const len = k % 2 === 0 ? r : r * 0.55;
    for (let d = 1; d <= (k % 2 === 0 ? 3 : 2); d++) {
      const t = (d / (k % 2 === 0 ? 3 : 2)) * len;
      dots.push([Math.cos(a) * t, Math.sin(a) * t]);
    }
  }
  if (state === 'skipped') {
    return <circle cx={x} cy={y} r={1.4} fill="none" stroke="#4a4c4e" strokeWidth="0.35" />;
  }
  const fill = state === 'completed' ? '#2b2d2f' : '#8d9092';
  return (
    <g transform={`translate(${x} ${y})`} opacity={state === 'upcoming' ? 0.5 : 1}>
      {dots.map(([dx, dy], i) => (
        <circle key={i} cx={dx} cy={dy} r={0.32} fill={fill} />
      ))}
    </g>
  );
}
