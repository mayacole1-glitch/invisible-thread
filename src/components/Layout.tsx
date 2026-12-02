import type { ReactNode } from 'react';
import { href } from '../lib/router';
import { isDemo } from '../lib/config';
import { useActiveSession } from '../lib/session';

export function Layout({ children }: { children: ReactNode }) {
  const session = useActiveSession();
  return (
    <div className="app">
      <header className="topbar">
        <a className="topbar__brand" href={href(session ? '/route' : '/')}>
          Invisible Thread
        </a>
        <span className="topbar__meta">
          {isDemo() && <span className="badge">Demo</span>}{' '}
          {session ? `Card ${session.cardId}` : 'No card'}
        </span>
      </header>
      <main className="screen" id="main">
        {children}
      </main>
    </div>
  );
}
