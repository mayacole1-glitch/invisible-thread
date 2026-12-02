import { useMemo } from 'react';
import { downloadSvg } from '../lib/laser/svgdoc';
import { laserFilesFor, previewSvg } from '../lib/laser';
import { completedCount, useActiveSession } from '../lib/session';
import { NoCard } from './NoCard';

/**
 * FUNCTIONAL PLACEHOLDER: previews and downloads the laser files.
 * Files are mm-unit SVGs with layers: cut (red hairline), engrave (black), emboss (blue).
 */
export function Export() {
  const session = useActiveSession();
  const files = useMemo(() => (session ? laserFilesFor(session) : null), [session]);
  if (!session || !files) return <NoCard />;
  if (!completedCount(session)) {
    return (
      <>
        <h2>Nothing to engrave yet</h2>
        <p className="muted">Complete at least one stop first.</p>
      </>
    );
  }
  const id = session.cardId;
  return (
    <>
      <span className="eyebrow">Gift shop laser</span>
      <h2>Your card, ready to cut.</h2>

      <h3>Card back: collage</h3>
      <div className="card-preview" style={{ background: 'var(--silver)', borderRadius: 8 }} dangerouslySetInnerHTML={{ __html: previewSvg(files.collage, false) }} />
      <button className="btn btn--primary" onClick={() => downloadSvg(files.collage, `card-${id}-back-collage.svg`)}>
        Download collage SVG (101.6 × 127 mm)
      </button>

      <div className="spacer" />
      <h3>Keychain charm</h3>
      <div style={{ width: 200, margin: '0 auto' }} dangerouslySetInnerHTML={{ __html: previewSvg(files.charm.svg) }} />
      <p>{files.charm.caption}</p>
      <button className="btn btn--primary" onClick={() => downloadSvg(files.charm.svg, `card-${id}-charm.svg`)}>
        Download charm SVG
      </button>
      <p className="muted" style={{ fontSize: 'var(--fs-xs)', marginTop: 'var(--space-4)' }}>
        Layers: cut = red hairline, engrave = black, emboss = blue. Units: mm.
      </p>
    </>
  );
}
