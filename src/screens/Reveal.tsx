import { useMemo } from 'react';
import { REVEAL_THRESHOLD } from '../lib/config';
import { laserFilesFor, previewSvg } from '../lib/laser';
import { href } from '../lib/router';
import { completedCount, useActiveSession } from '../lib/session';
import { NoCard } from './NoCard';

export function Reveal() {
  const session = useActiveSession();
  const files = useMemo(() => (session ? laserFilesFor(session) : null), [session]);
  if (!session || !files) return <NoCard />;
  const done = completedCount(session);
  if (done < REVEAL_THRESHOLD) {
    return (
      <>
        <span className="eyebrow">Blind box</span>
        <h2>Still sealed.</h2>
        <p>
          Complete {REVEAL_THRESHOLD - done} more {REVEAL_THRESHOLD - done === 1 ? 'stop' : 'stops'} to open it.
        </p>
        <a className="btn btn--ghost" href={href('/route')}>Back to my route</a>
      </>
    );
  }
  return (
    <>
      <span className="eyebrow">Blind box</span>
      <h2>Your shape is ready.</h2>
      <div style={{ width: 220, margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: previewSvg(files.charm.svg) }} />
      <p>{files.charm.caption}</p>
      <a className="btn btn--primary" href={href('/export')}>Go to export</a>
    </>
  );
}
