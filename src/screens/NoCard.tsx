import { href } from '../lib/router';

export function NoCard() {
  return (
    <>
      <h2>No card yet</h2>
      <p>Tap your aluminum card on your phone to start.</p>
      <a className="btn btn--ghost" href={href('/')}>
        Back to start
      </a>
    </>
  );
}
