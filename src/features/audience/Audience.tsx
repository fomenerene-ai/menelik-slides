import { useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
import { isHostMsg, PEER_PREFIX, type GuestMsg, type LiveQuestion } from '../../live/protocol';
import { messageFor } from '../../live/host';

function voterId(): string {
  try {
    let id = localStorage.getItem('menelik-slides:voter');
    if (!id) {
      id = Math.random().toString(36).slice(2);
      localStorage.setItem('menelik-slides:voter', id);
    }
    return id;
  } catch {
    return Math.random().toString(36).slice(2);
  }
}

/** Page du public : rejoint la session, affiche la question en cours, envoie le vote. */
export function Audience({ peerId }: { peerId: string }) {
  const [status, setStatus] = useState<'connecting' | 'ready' | 'error' | 'closed'>('connecting');
  const [error, setError] = useState('');
  const [title, setTitle] = useState('');
  const [q, setQ] = useState<LiveQuestion | null>(null);
  const [reveal, setReveal] = useState(false);
  const [answer, setAnswer] = useState<number | undefined>();
  const [choices, setChoices] = useState<Record<string, number>>({});
  const conn = useRef<DataConnection | null>(null);
  const voter = useRef(voterId());

  useEffect(() => {
    const peer = new Peer();
    peer.on('open', () => {
      const c = peer.connect(PEER_PREFIX + peerId, { reliable: true });
      conn.current = c;
      c.on('open', () => setStatus('ready'));
      c.on('data', (d) => {
        if (!isHostMsg(d)) return;
        if (d.t === 'state') {
          setTitle(d.deckTitle);
          setQ(d.question);
          setReveal(d.reveal);
          setAnswer(d.answer);
        }
      });
      c.on('close', () => setStatus('closed'));
      c.on('error', () => setStatus('closed'));
    });
    peer.on('error', (e) => {
      setStatus('error');
      setError(messageFor(e));
    });
    return () => peer.destroy();
  }, [peerId]);

  const vote = (i: number) => {
    if (!q || reveal || !conn.current) return;
    const msg: GuestMsg = { t: 'vote', slideId: q.slideId, choice: i, voter: voter.current };
    conn.current.send(msg);
    setChoices((c) => ({ ...c, [q.slideId]: i }));
  };

  const mine = q ? choices[q.slideId] : undefined;

  return (
    <div className="join">
      <div className="row">
        <div className="logo-mark">M</div>
        <div className="grow">
          <b>{title || 'Menelik Slides'}</b>
          <div className="muted small">Session en direct</div>
        </div>
      </div>
      {status === 'connecting' && <p className="muted">Connexion à la présentation…</p>}
      {status === 'error' && <p className="err">{error}</p>}
      {status === 'closed' && <p className="note">La session est terminée.</p>}
      {status === 'ready' && !q && <p className="note">Connecté. Les questions apparaîtront ici quand le présentateur les affichera.</p>}
      {status === 'ready' && q && (
        <>
          <div className="muted small" style={{ textTransform: 'uppercase', letterSpacing: '.1em' }}>{q.kind === 'quiz' ? 'Quiz' : 'Sondage'}</div>
          <h2 style={{ margin: 0 }}>{q.question}</h2>
          {q.options.map((o, i) => (
            <button
              key={i}
              className={`btn opt ${mine === i ? 'chosen' : ''} ${reveal && answer === i ? 'right' : ''}`}
              disabled={reveal}
              onClick={() => vote(i)}
            >
              <b style={{ marginRight: 10 }}>{String.fromCharCode(65 + i)}</b> {o}
              {reveal && answer === i ? '  ✓' : ''}
            </button>
          ))}
          {mine !== undefined && !reveal && <p className="muted small">Réponse envoyée. Tu peux encore changer d’avis.</p>}
          {reveal && q.kind === 'quiz' && mine !== undefined && (
            <p className={mine === answer ? 'note' : 'err'}>{mine === answer ? 'Bonne réponse !' : 'Raté, la bonne réponse est en vert.'}</p>
          )}
          {reveal && q.kind === 'poll' && <p className="muted">Vote clos.</p>}
        </>
      )}
    </div>
  );
}
