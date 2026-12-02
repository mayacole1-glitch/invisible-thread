import { useState } from 'react';
import { getWorkerUrl, isDemo, setDemo, setWorkerUrl, REVEAL_THRESHOLD } from '../lib/config';
import { checkClaude } from '../lib/claude';
import { href, navigate } from '../lib/router';
import {
  openCard,
  replaceSession,
  resetAll,
  resetCard,
  resumePath,
  store,
  updateActive,
  useActiveSession,
} from '../lib/session';
import { generateRoute } from '../lib/route';
import { SAMPLE_VISITORS } from '../lib/route/samples';

/** Hidden control room for the presentation: #/admin */
export function Admin() {
  const session = useActiveSession();
  const [demo, setDemoState] = useState(isDemo());
  const [worker, setWorker] = useState(getWorkerUrl());
  const [claudeStatus, setClaudeStatus] = useState('');
  const all = store.list();

  const loadSample = async (key: string) => {
    if (!session) return;
    const sample = SAMPLE_VISITORS[key];
    const r = await generateRoute(sample.answers, session.cardId);
    updateActive((s) => {
      s.calibration = sample.answers;
      s.phase = 'routed';
      s.route = r.stops;
      s.routeSource = r.source;
      s.routeIntro = r.intro;
    });
    navigate('/route');
  };

  const jumpTo = async (target: 'calibrate' | 'route' | 'reveal-ready') => {
    if (!session) return;
    const s = structuredClone(session);
    if (target !== 'calibrate' && !s.route) {
      const r = await generateRoute(SAMPLE_VISITORS.dreamer.answers, s.cardId);
      s.calibration = SAMPLE_VISITORS.dreamer.answers;
      s.route = r.stops;
      s.routeSource = r.source;
      s.routeIntro = r.intro;
    }
    if (target === 'calibrate') {
      s.phase = 'calibrating';
      s.route = null;
      s.calibrationStep = 0;
    } else {
      s.phase = 'routed';
      s.route!.forEach((r, i) => {
        r.status = target === 'reveal-ready' && i < REVEAL_THRESHOLD ? 'completed' : 'upcoming';
      });
    }
    replaceSession(s);
    navigate(target === 'reveal-ready' ? '/reveal' : '/' + target);
  };

  return (
    <>
      <span className="eyebrow">Admin</span>
      <h2>Control room</h2>

      <div className="panel stack">
        <label style={{ display: 'flex', gap: 12, alignItems: 'center', minHeight: 'var(--tap)' }}>
          <input
            type="checkbox"
            checked={demo}
            onChange={(e) => {
              setDemo(e.target.checked);
              setDemoState(e.target.checked);
            }}
            style={{ width: 24, height: 24 }}
          />
          Demo mode (canned Claude responses, fake second visitor)
        </label>
      </div>

      <div className="spacer" />
      <div className="panel stack">
        <label htmlFor="worker">Claude proxy (Cloudflare Worker) URL</label>
        <input id="worker" value={worker} placeholder="https://invisible-thread.<you>.workers.dev" onChange={(e) => setWorker(e.target.value)}
          style={{ minHeight: 'var(--tap)', fontSize: 'var(--fs-sm)', padding: '0 12px' }} />
        <button className="btn" onClick={async () => { setWorkerUrl(worker); setClaudeStatus('Checking…'); setClaudeStatus(await checkClaude()); }}>
          Save and test Claude
        </button>
        {claudeStatus && <p role="status" style={{ margin: 0 }}>{claudeStatus}</p>}
      </div>

      <div className="spacer" />
      <h3>Active card</h3>
      {session ? (
        <>
          <dl className="kv">
            <dt>Card</dt>
            <dd>{session.cardId}</dd>
            <dt>Phase</dt>
            <dd>{session.phase}</dd>
            <dt>Stops</dt>
            <dd>
              {session.route
                ? `${session.route.filter((r) => r.status === 'completed').length} done / ${session.route.length}`
                : '—'}
            </dd>
          </dl>
          <div className="spacer" />
          <div className="stack">
            {Object.entries(SAMPLE_VISITORS).map(([k, v]) => (
              <button key={k} className="btn btn--cobalt" onClick={() => loadSample(k)}>Route for sample: {v.label}</button>
            ))}
            <button className="btn" onClick={() => jumpTo('calibrate')}>Jump: start of Tuning In</button>
            <button className="btn" onClick={() => jumpTo('route')}>Jump: fresh route</button>
            <button className="btn" onClick={() => jumpTo('reveal-ready')}>Jump: {REVEAL_THRESHOLD} stops done (reveal ready)</button>
            <button
              className="btn btn--ghost"
              onClick={() => updateActive((s) => void (s.sharedStops = []))}
            >
              Clear shared stops
            </button>
            <button className="btn btn--ghost" style={{ borderColor: 'var(--red)' }} onClick={() => resetCard(session.cardId)}>
              Reset this card
            </button>
          </div>
        </>
      ) : (
        <p className="muted">No active card.</p>
      )}

      <div className="spacer" />
      <h3>All cards on this device</h3>
      {all.length === 0 && <p className="muted">None.</p>}
      <ul className="stack" style={{ listStyle: 'none', padding: 0 }}>
        {all.map((s) => (
          <li key={s.cardId}>
            <button
              className="btn btn--ghost"
              onClick={() => {
                const { session: opened } = openCard(s.cardId);
                navigate(resumePath(opened));
              }}
            >
              {s.cardId} · {s.phase}
            </button>
          </li>
        ))}
      </ul>
      <div className="spacer" />
      <div className="stack">
        <a className="btn" href={href('/card/test-' + Date.now().toString(36))}>New test card</a>
        <button className="btn btn--ghost" style={{ borderColor: 'var(--red)' }} onClick={resetAll}>
          Reset everything
        </button>
      </div>

      {session && (
        <>
          <div className="spacer" />
          <details>
            <summary>Raw session</summary>
            <pre className="json">{JSON.stringify(session, null, 2)}</pre>
          </details>
        </>
      )}
    </>
  );
}
