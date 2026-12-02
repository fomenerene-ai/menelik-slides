// Messages échangés entre le présentateur et le public (WebRTC via PeerJS).

export interface LiveQuestion {
  slideId: string;
  kind: 'quiz' | 'poll';
  question: string;
  options: string[];
}

export type HostMsg =
  | { t: 'state'; question: LiveQuestion | null; reveal: boolean; answer?: number; deckTitle: string }
  | { t: 'ack'; slideId: string; choice: number };

export type GuestMsg = { t: 'vote'; slideId: string; choice: number; voter: string };

export function isGuestMsg(x: unknown): x is GuestMsg {
  if (!x || typeof x !== 'object') return false;
  const m = x as Record<string, unknown>;
  return m.t === 'vote' && typeof m.slideId === 'string' && typeof m.voter === 'string' && Number.isInteger(m.choice);
}

export function isHostMsg(x: unknown): x is HostMsg {
  if (!x || typeof x !== 'object') return false;
  const m = x as Record<string, unknown>;
  return m.t === 'state' || m.t === 'ack';
}

/** Comptage des votes : un vote par participant, le dernier compte. */
export class Tally {
  private votes = new Map<string, Map<string, number>>();

  vote(slideId: string, voter: string, choice: number, optionCount: number): boolean {
    if (choice < 0 || choice >= optionCount) return false;
    let m = this.votes.get(slideId);
    if (!m) this.votes.set(slideId, (m = new Map()));
    m.set(voter, choice);
    return true;
  }

  counts(slideId: string, optionCount: number): number[] {
    const out = Array.from({ length: optionCount }, () => 0);
    for (const c of this.votes.get(slideId)?.values() ?? []) if (c < optionCount) out[c] = (out[c] ?? 0) + 1;
    return out;
  }

  reset(slideId: string) {
    this.votes.delete(slideId);
  }
}

export const PEER_PREFIX = 'menelik-slides-';

export function joinUrl(peerId: string): string {
  const base = location.href.split('#')[0];
  return `${base}#/join/${peerId.replace(PEER_PREFIX, '')}`;
}
