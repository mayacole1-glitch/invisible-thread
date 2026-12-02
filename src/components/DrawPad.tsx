import { useEffect, useRef, useState } from 'react';

/** Minimal touch drawing canvas with undo/clear. Calls onChange with a PNG data URL. */
export function DrawPad({ onChange, label }: { onChange: (dataUrl: string | undefined) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const strokes = useRef<[number, number][][]>([]);
  const [count, setCount] = useState(0);

  const redraw = () => {
    const c = ref.current!, ctx = c.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#0a0a0a';
    ctx.lineWidth = 6;
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const s of strokes.current) {
      ctx.beginPath();
      s.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
      ctx.stroke();
    }
  };
  useEffect(redraw, []);

  const pos = (e: React.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * 600, ((e.clientY - r.top) / r.height) * 600];
  };
  const emit = () => {
    setCount(strokes.current.length);
    onChange(strokes.current.length ? ref.current!.toDataURL('image/png') : undefined);
  };

  return (
    <div className="stack">
      <canvas
        ref={ref}
        width={600}
        height={600}
        aria-label={label}
        style={{ width: '100%', aspectRatio: '1', borderRadius: 12, touchAction: 'none', background: '#fff' }}
        onPointerDown={(e) => { (e.target as Element).setPointerCapture(e.pointerId); strokes.current.push([pos(e)]); redraw(); }}
        onPointerMove={(e) => { if (e.buttons) { strokes.current.at(-1)?.push(pos(e)); redraw(); } }}
        onPointerUp={emit}
      />
      <div style={{ display: 'flex', gap: 8 }}>
        <button type="button" className="btn btn--ghost" disabled={!count} onClick={() => { strokes.current.pop(); redraw(); emit(); }}>Undo</button>
        <button type="button" className="btn btn--ghost" disabled={!count} onClick={() => { strokes.current = []; redraw(); emit(); }}>Clear</button>
      </div>
    </div>
  );
}
