import { floorLabel, getArtwork } from '../lib/data';
import { href, navigate } from '../lib/router';
import { updateActive, useActiveSession } from '../lib/session';
import type { StopStatus } from '../lib/types';
import { NoCard } from './NoCard';

export function Station({ stationId }: { stationId: string }) {
  const session = useActiveSession();
  if (!session) return <NoCard />;
  const art = getArtwork(stationId);
  const stop = session.route?.find((r) => r.artworkId === stationId);

  if (!art) {
    return (
      <>
        <h2>Unknown station</h2>
        <a className="btn btn--ghost" href={href('/route')}>Back to route</a>
      </>
    );
  }

  const mark = (status: StopStatus) => {
    updateActive((s) => {
      const st = s.route?.find((r) => r.artworkId === stationId);
      if (st) {
        st.status = status;
        if (status === 'completed') st.completedAt = Date.now();
      }
    });
    navigate('/route');
  };

  return (
    <>
      <span className="eyebrow">Station · {floorLabel(art)}</span>
      <h2>{art.title}</h2>
      <p className="muted">
        {art.artist}, {art.date}. {art.medium}.
      </p>
      {(art.factCard || art.description) && (
        <div className="panel">
          <p style={{ margin: 0 }}>{art.factCard ?? art.description}</p>
        </div>
      )}
      {stop?.personalReason && (
        <p style={{ marginTop: 'var(--space-4)' }}>
          <span className="eyebrow">Why it’s on your thread · interpretation</span>
          {stop.personalReason}
        </p>
      )}
      <p className="muted" style={{ fontSize: 'var(--fs-xs)' }}>
        Data: MoMA collection (modified). <a href={art.momaUrl} target="_blank" rel="noreferrer">moma.org</a>
      </p>
      <div className="spacer" />
      {!stop ? (
        <p className="muted">This work isn’t on your route.</p>
      ) : stop.status === 'upcoming' ? (
        <div className="stack">
          <button className="btn btn--primary" onClick={() => mark('completed')}>
            Place card in the machine (stub)
          </button>
          <button className="btn btn--ghost" onClick={() => mark('skipped')}>
            Skip this stop — leave a dark star
          </button>
        </div>
      ) : (
        <p>
          Status: <strong>{stop.status}</strong>
        </p>
      )}
    </>
  );
}
