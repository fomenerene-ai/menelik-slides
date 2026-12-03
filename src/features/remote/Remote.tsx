import { useEffect, useRef, useState } from 'react';
import Peer, { type DataConnection } from 'peerjs';
import { messageFor } from '../../live/host';
import { isRemoteHostMsg, REMOTE_PREFIX, type PhoneMsg, type RemoteCmd, type RemoteSnap } from '../../live/remote';
import { fmtMs } from '../../core/rehearsal';
import { Icon } from '../../ui/blocks';

/** Télécommande sur téléphone : grands boutons, notes, chrono. */
export function Remote({ peerId, token }: { peerId: string; token: string }) {
  const [status, setStatus] = useState<'connecting' | 'ready' | 'error' | 'closed' | 'denied'>('connecting');
  const [error, setError] = useState('');
  const [snap, setSnap] = useState<RemoteSnap | null>(null);
  const [base, setBase] = useState(0);
  const [now, setNow] = useState(Date.now());
  const conn = useRef<DataConnection | null>(null);

  useEffect(() => {
    const peer = new Peer();
    peer.on('open', () => {
      const c = peer.connect(REMOTE_PREFIX + peerId, { reliable: true });
      conn.current = c;
      c.on('open', () => {
        const hello: PhoneMsg = { t: 'hello', token };
        c.send(hello);
        setStatus('ready');
      });
      c.on('data', (d) => {
        if (!isRemoteHostMsg(d)) return;
        if (d.t === 'denied') return setStatus('denied');
        setSnap(d);
        setBase(Date.now() - d.elapsed);
      });
      c.on('close', () => setStatus((s) => (s === 'denied' ? s : 'closed')));
      c.on('error', () => setStatus('closed'));
    });
    peer.on('error', (e) => {
      setStatus('error');
      setError(messageFor(e));
    });
    return () => peer.destroy();
  }, [peerId, token]);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  const send = (cmd: RemoteCmd) => {
    const msg: PhoneMsg = { t: 'cmd', cmd };
    try {
      conn.current?.send(msg);
      navigator.vibrate?.(15);
    } catch {
      setStatus('closed');
    }
  };

  const elapsed = snap ? (snap.running ? now - base : snap.elapsed) : 0;

  return (
    <div className="remote">
      <header className="row">
        <div className="logo-mark">M</div>
        <div className="grow">
          <b>{snap?.title || 'Télécommande'}</b>
          <div className="muted small">{snap ? `${snap.i + 1} / ${snap.n}${snap.steps ? `, étape ${snap.step} / ${snap.steps}` : ''}` : 'Menelik Slides'}</div>
        </div>
        {snap && <span className="rm-clock">{fmtMs(elapsed)}</span>}
      </header>
      {status === 'connecting' && <p className="muted">Connexion à la présentation…</p>}
      {status === 'error' && <p className="err">{error}</p>}
      {status === 'denied' && <p className="err">Lien refusé. Rescanne le QR code affiché par la présentation.</p>}
      {status === 'closed' && <p className="note">La présentation est fermée.</p>}
      {status === 'ready' && snap && (
        <>
          <div className="rm-now">
            <span className="muted small">Maintenant</span>
            <b>{snap.frame}</b>
            {snap.next && <span className="muted small">Ensuite : {snap.next}</span>}
          </div>
          <div className="rm-notes">{snap.notes || <span className="muted">Pas de notes pour cette frame.</span>}</div>
          <div className="rm-pad">
            <button className="rm-btn" onClick={() => send('prev')} aria-label="Précédent">
              <Icon name="ChevronLeft" size={40} />
            </button>
            <button className="rm-btn main" onClick={() => send('next')} aria-label="Suivant">
              <Icon name="ChevronRight" size={48} />
            </button>
          </div>
          <div className="row">
            <button className={`btn grow ${snap.black ? 'primary' : ''}`} onClick={() => send('black')}>
              <Icon name="Moon" size={18} /> {snap.black ? 'Rallumer' : 'Écran noir'}
            </button>
            <button className="btn grow" onClick={() => send('overview')}>
              <Icon name="Map" size={18} /> Vue d’ensemble
            </button>
          </div>
        </>
      )}
    </div>
  );
}
