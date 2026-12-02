import { href } from '../lib/router';
import { useActiveSession, resumePath } from '../lib/session';

export function Home() {
  const session = useActiveSession();
  return (
    <>
      <span className="eyebrow">MoMA × Anthropic</span>
      <h1>Invisible Thread</h1>
      <p className="lede">Tap your aluminum card on your phone to begin.</p>
      <div className="stack">
        {session ? (
          <a className="btn btn--primary" href={href(resumePath(session))}>
            Continue with card {session.cardId}
          </a>
        ) : (
          <a className="btn btn--primary" href={href('/card/demo-' + Math.random().toString(36).slice(2, 7))}>
            Try without a card
          </a>
        )}
      </div>
    </>
  );
}
