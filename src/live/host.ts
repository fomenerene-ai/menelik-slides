import Peer, { type DataConnection } from 'peerjs';
import QRCode from 'qrcode';
import { isGuestMsg, joinUrl, PEER_PREFIX, Tally, type HostMsg, type LiveQuestion } from './protocol';

export type HostStatus = 'off' | 'starting' | 'ready' | 'error';

export interface HostSnapshot {
  status: HostStatus;
  error?: string;
  url?: string;
  qr?: string;
  participants: number;
  version: number;
}

/** Session live côté présentateur : diffuse la question courante et compte les votes. */
export class LiveHost {
  private peer: Peer | null = null;
  private conns = new Set<DataConnection>();
  readonly tally = new Tally();
  private question: LiveQuestion | null = null;
  private reveal = false;
  private answer: number | undefined;
  private listeners = new Set<(s: HostSnapshot) => void>();
  snap: HostSnapshot = { status: 'off', participants: 0, version: 0 };

  constructor(private deckTitle: string) {}

  subscribe(fn: (s: HostSnapshot) => void) {
    this.listeners.add(fn);
    fn(this.snap);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<HostSnapshot> = {}) {
    this.snap = { ...this.snap, ...patch, participants: this.conns.size, version: this.snap.version + 1 };
    for (const l of this.listeners) l(this.snap);
  }

  start() {
    if (this.peer) return;
    const id = PEER_PREFIX + Math.random().toString(36).slice(2, 8);
    this.emit({ status: 'starting' });
    const peer = new Peer(id);
    this.peer = peer;
    peer.on('open', async (pid) => {
      const url = joinUrl(pid);
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 560, errorCorrectionLevel: 'M' });
      this.emit({ status: 'ready', url, qr });
    });
    peer.on('connection', (conn) => {
      conn.on('open', () => {
        this.conns.add(conn);
        this.send(conn, this.state());
        this.emit();
      });
      conn.on('data', (d) => {
        if (!isGuestMsg(d) || !this.question || d.slideId !== this.question.slideId) return;
        if (this.reveal) return; // votes clos
        if (this.tally.vote(d.slideId, d.voter, d.choice, this.question.options.length)) {
          this.send(conn, { t: 'ack', slideId: d.slideId, choice: d.choice });
          this.emit();
        }
      });
      const drop = () => {
        this.conns.delete(conn);
        this.emit();
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    peer.on('error', (e) => this.emit({ status: 'error', error: messageFor(e) }));
    peer.on('disconnected', () => peer.reconnect());
  }

  private state(): HostMsg {
    return {
      t: 'state',
      question: this.question,
      reveal: this.reveal,
      deckTitle: this.deckTitle,
      ...(this.reveal && this.answer !== undefined ? { answer: this.answer } : {}),
    };
  }

  private send(conn: DataConnection, msg: HostMsg) {
    try {
      conn.send(msg);
    } catch {
      // connexion fermée entre-temps
    }
  }

  private broadcast() {
    const msg = this.state();
    for (const c of this.conns) this.send(c, msg);
  }

  /** Question affichée (null si la slide courante n'est pas interactive). */
  setQuestion(q: LiveQuestion | null, answer?: number) {
    if (q?.slideId !== this.question?.slideId) this.reveal = false;
    this.question = q;
    this.answer = answer;
    this.broadcast();
    this.emit();
  }

  setReveal(reveal: boolean) {
    this.reveal = reveal;
    this.broadcast();
    this.emit();
  }

  resetVotes(slideId: string) {
    this.tally.reset(slideId);
    this.reveal = false;
    this.broadcast();
    this.emit();
  }

  stop() {
    for (const c of this.conns) c.close();
    this.conns.clear();
    this.peer?.destroy();
    this.peer = null;
    this.emit({ status: 'off' });
  }
}

export function messageFor(e: unknown): string {
  const type = (e as { type?: string })?.type;
  switch (type) {
    case 'network':
    case 'server-error':
    case 'socket-error':
      return 'Serveur de mise en relation injoignable. Vérifie la connexion internet.';
    case 'peer-unavailable':
      return 'Session introuvable. Vérifie le lien ou demande au présentateur de relancer le live.';
    case 'browser-incompatible':
      return 'Ce navigateur ne gère pas WebRTC. Utilise Chrome, Safari ou Firefox récents.';
    case 'unavailable-id':
      return 'Identifiant de session déjà pris. Relance le live.';
    default:
      return 'Connexion live interrompue.';
  }
}
