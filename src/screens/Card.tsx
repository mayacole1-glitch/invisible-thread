import { useEffect } from 'react';
import { navigate } from '../lib/router';
import { openCard, resumePath } from '../lib/session';

/** Entry point from the NFC tag: #/card/:cardId */
export function Card({ cardId }: { cardId: string }) {
  useEffect(() => {
    const clean = cardId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
    if (!clean) return navigate('/', { replace: true });
    const { session } = openCard(clean);
    navigate(resumePath(session), { replace: true });
  }, [cardId]);

  return <p className="muted" role="status">Reading your card…</p>;
}
