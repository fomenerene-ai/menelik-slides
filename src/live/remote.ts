// Télécommande : le téléphone du présentateur pilote la présentation (WebRTC via PeerJS).
// Le lien porte un jeton secret : sans lui, aucune commande n'est acceptée.
import Peer, { type DataConnection } from 'peerjs';
import QRCode from 'qrcode';
import { messageFor } from './host';

export type RemoteCmd = 'next' | 'prev' | 'black' | 'overview';

export interface RemoteSnap {
  t: 'snap';
  title: string;
  i: number;
  n: number;
  step: number;
  steps: number;
  frame: string;
  next: string;
  notes: string;
  black: boolean;
  /** Temps écoulé (ms) au moment de l'envoi. */
  elapsed: number;
  running: boolean;
}

export type PhoneMsg = { t: 'hello'; token: string } | { t: 'cmd'; cmd: RemoteCmd };
export type RemoteHostMsg = RemoteSnap | { t: 'denied' };

const CMDS: RemoteCmd[] = ['next', 'prev', 'black', 'overview'];

export function isPhoneMsg(x: unknown): x is PhoneMsg {
  if (!x || typeof x !== 'object') return false;
  const m = x as Record<string, unknown>;
  if (m.t === 'hello') return typeof m.token === 'string';
  return m.t === 'cmd' && CMDS.includes(m.cmd as RemoteCmd);
}

export function isRemoteHostMsg(x: unknown): x is RemoteHostMsg {
  if (!x || typeof x !== 'object') return false;
  const t = (x as { t?: unknown }).t;
  return t === 'snap' || t === 'denied';
}

export const REMOTE_PREFIX = 'menelik-remote-';

export function randomToken(n = 16): string {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
}

export function remoteUrl(id: string, token: string): string {
  return `${location.href.split('#')[0]}#/remote/${id}/${token}`;
}

export interface RemoteStatus {
  status: 'off' | 'starting' | 'ready' | 'error';
  error?: string;
  url?: string;
  qr?: string;
  phones: number;
}

export class RemoteHost {
  private peer: Peer | null = null;
  private authed = new Set<DataConnection>();
  private snap: RemoteSnap | null = null;
  private listeners = new Set<(s: RemoteStatus) => void>();
  private readonly id = randomToken(10);
  private readonly token = randomToken();
  status: RemoteStatus = { status: 'off', phones: 0 };

  constructor(private onCmd: (c: RemoteCmd) => void) {}

  subscribe(fn: (s: RemoteStatus) => void) {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private emit(patch: Partial<RemoteStatus> = {}) {
    this.status = { ...this.status, ...patch, phones: this.authed.size };
    for (const l of this.listeners) l(this.status);
  }

  start() {
    if (this.peer) return;
    this.emit({ status: 'starting' });
    const peer = new Peer(REMOTE_PREFIX + this.id);
    this.peer = peer;
    peer.on('open', async () => {
      const url = remoteUrl(this.id, this.token);
      const qr = await QRCode.toDataURL(url, { margin: 1, width: 480, errorCorrectionLevel: 'M' });
      this.emit({ status: 'ready', url, qr });
    });
    peer.on('connection', (conn) => {
      conn.on('data', (d) => {
        if (!isPhoneMsg(d)) return;
        if (d.t === 'hello') {
          if (d.token !== this.token) {
            this.send(conn, { t: 'denied' });
            setTimeout(() => conn.close(), 300);
            return;
          }
          this.authed.add(conn);
          if (this.snap) this.send(conn, this.snap);
          this.emit();
        } else if (this.authed.has(conn)) this.onCmd(d.cmd);
      });
      const drop = () => {
        this.authed.delete(conn);
        this.emit();
      };
      conn.on('close', drop);
      conn.on('error', drop);
    });
    peer.on('error', (e) => this.emit({ status: 'error', error: messageFor(e) }));
    peer.on('disconnected', () => peer.reconnect());
  }

  private send(conn: DataConnection, msg: RemoteHostMsg) {
    try {
      conn.send(msg);
    } catch {
      // connexion fermée entre-temps
    }
  }

  update(snap: RemoteSnap) {
    this.snap = snap;
    for (const c of this.authed) this.send(c, snap);
  }

  stop() {
    for (const c of this.authed) c.close();
    this.authed.clear();
    this.peer?.destroy();
    this.peer = null;
    this.emit({ status: 'off' });
  }
}
