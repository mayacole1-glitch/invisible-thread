import { useState, type CSSProperties } from 'react';
import { DrawPad } from '../components/DrawPad';
import { analyzeSound, shrinkImage } from '../lib/media';
import { navigate } from '../lib/router';
import { generateRoute } from '../lib/route';
import { OPEN_TO_ANYTHING, QUESTIONS, THEME_OPTIONS } from '../lib/route/questions';
import { updateActive, useActiveSession } from '../lib/session';
import type { Answer, CalibrationAnswers } from '../lib/types';
import { NoCard } from './NoCard';

/**
 * FUNCTIONAL PLACEHOLDER for Tuning In, so the engine can be tested end to end.
 * The designed UI replaces this. Contract: build CalibrationAnswers
 * (src/lib/types.ts) and call generateRoute(answers, cardId).
 */
const input: CSSProperties = { minHeight: 'var(--tap)', fontSize: 'var(--fs-md)', padding: '0 12px', width: '100%' };

export function Calibrate() {
  const session = useActiveSession();
  const [answers, setAnswers] = useState<CalibrationAnswers>(session?.calibration ?? {});
  const [busy, setBusy] = useState(false);
  if (!session) return <NoCard />;

  const set = (id: string, patch: Partial<Answer>) =>
    setAnswers((a) => ({ ...a, [id]: { ...a[id], ...patch, questionId: id, skipped: false } }));

  const finish = async () => {
    setBusy(true);
    const result = await generateRoute(answers, session.cardId);
    if (result.error) console.warn('Route fell back:', result.error);
    // Privacy: face/pose photos are used once for the route, never stored.
    const stored = structuredClone(answers);
    for (const a of Object.values(stored)) if (a.mode === 'face' || a.mode === 'pose') delete a.image;
    updateActive((s) => {
      s.calibration = stored;
      s.phase = 'routed';
      s.route = result.stops;
      s.routeSource = result.source;
      s.routeIntro = result.intro;
    });
    navigate('/route');
  };

  return (
    <>
      <span className="eyebrow">Tuning In · placeholder UI</span>
      <h2>Let’s find your frequency.</h2>
      <div className="stack">
        {QUESTIONS.map((q, i) => {
          const a = answers[q.id];
          return (
            <fieldset key={q.id} className="panel stack" style={{ margin: 0 }}>
              <legend className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
                {i + 1} / {QUESTIONS.length} · {q.title}
              </legend>
              <strong>{q.prompt}</strong>

              {q.kind === 'color' && (
                <>
                  <input type="color" aria-label="Color" value={a?.color?.hex ?? '#1f3bff'} style={{ width: '100%', height: 'var(--tap)' }}
                    onChange={(e) => set(q.id, { color: { ...a?.color, name: a?.color?.name ?? '', hex: e.target.value } })} />
                  <label>Brightness
                    <input type="range" min={0} max={1} step={0.05} value={a?.color?.brightness ?? 0.5} style={{ width: '100%' }}
                      onChange={(e) => set(q.id, { color: { hex: a?.color?.hex ?? '#1f3bff', name: a?.color?.name ?? '', brightness: +e.target.value } })} />
                  </label>
                  <input style={input} placeholder="Name your color (optional)" value={a?.color?.name ?? ''}
                    onChange={(e) => set(q.id, { color: { hex: a?.color?.hex ?? '#1f3bff', brightness: a?.color?.brightness, name: e.target.value } })} />
                </>
              )}

              {q.kind === 'text' && (
                <input style={input} placeholder="a word, or invent one" value={a?.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} />
              )}

              {q.kind === 'drawing' && (
                <>
                  <DrawPad label="Drawing canvas" onChange={(img) => set(q.id, { image: img })} />
                  <input style={input} placeholder="What is it? (optional)" value={a?.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} />
                </>
              )}

              {q.kind === 'trace' && (
                <>
                  <input style={input} placeholder="I see…" value={a?.choice === 'shapes' ? '' : a?.text ?? ''}
                    onChange={(e) => set(q.id, { text: e.target.value, choice: undefined })} />
                  <button type="button" className={`btn ${a?.choice === 'shapes' ? 'btn--primary' : 'btn--ghost'}`}
                    onClick={() => set(q.id, { choice: 'shapes', text: 'I just like the shapes' })}>I just like the shapes</button>
                </>
              )}

              {q.kind === 'express' && (
                <>
                  <div style={{ display: 'flex', gap: 8 }}>
                    {(['pose', 'face', 'sound'] as const).map((m) => (
                      <button key={m} type="button" className={`btn ${a?.mode === m ? 'btn--primary' : 'btn--ghost'}`} onClick={() => set(q.id, { mode: m })}>{m}</button>
                    ))}
                  </div>
                  {(a?.mode === 'pose' || a?.mode === 'face') && (
                    <input type="file" accept="image/*" capture="user" aria-label={`Take a photo of your ${a.mode}`}
                      onChange={async (e) => { const f = e.target.files?.[0]; if (f) set(q.id, { image: await shrinkImage(f, 384) }); }} />
                  )}
                  {a?.mode === 'sound' && (
                    <input type="file" accept="audio/*" capture aria-label="Record a sound"
                      onChange={async (e) => { const f = e.target.files?.[0]; if (f) set(q.id, { sound: await analyzeSound(f).catch(() => undefined) }); }} />
                  )}
                  {a?.sound && <p className="muted">Heard: {a.sound.pitch}, loudness {Math.round(a.sound.loudness * 100)}%</p>}
                  <input style={input} placeholder="Or describe it in words" value={a?.text ?? ''} onChange={(e) => set(q.id, { text: e.target.value })} />
                </>
              )}

              {q.kind === 'themes' && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                  <button type="button" className={`btn ${a?.choice === OPEN_TO_ANYTHING ? 'btn--primary' : 'btn--ghost'}`} style={{ width: 'auto' }}
                    onClick={() => set(q.id, { choice: OPEN_TO_ANYTHING, themes: [] })}>Open to anything</button>
                  {THEME_OPTIONS.map((t) => {
                    const on = a?.themes?.includes(t.id);
                    return (
                      <button key={t.id} type="button" aria-pressed={!!on} className={`btn ${on ? 'btn--primary' : 'btn--ghost'}`} style={{ width: 'auto' }}
                        onClick={() => {
                          const cur = (a?.themes ?? []).filter((x) => x !== t.id);
                          set(q.id, { choice: 'theme', themes: on ? cur : [...cur, t.id].slice(-2) });
                        }}>{t.label}</button>
                    );
                  })}
                </div>
              )}

              <button type="button" className="btn btn--ghost" style={{ fontSize: 'var(--fs-sm)' }}
                onClick={() => setAnswers((x) => ({ ...x, [q.id]: { questionId: q.id, skipped: true } }))}>
                {a?.skipped ? 'Skipped' : 'Skip'}
              </button>
            </fieldset>
          );
        })}
      </div>
      <div className="spacer" />
      <button className="btn btn--primary" onClick={finish} disabled={busy}>
        {busy ? 'Finding your thread…' : 'Build my route'}
      </button>
    </>
  );
}
