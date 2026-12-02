import { href } from '../lib/router';

export function NotFound() {
  return (
    <>
      <h2>Lost the thread.</h2>
      <a className="btn btn--ghost" href={href('/')}>Back to start</a>
    </>
  );
}
