/** Dépôt public où sont publiées les versions (installeurs et APK). */
export const REPO = 'fomenerene-ai/menelik-slides';
export const RELEASES_URL = `https://github.com/${REPO}/releases/latest`;

/** Compare deux versions « 1.2.3 » (préfixe v toléré). */
export function isNewer(candidate: string, current: string): boolean {
  const parse = (v: string) => v.replace(/^v/, '').split(/[.+-]/).slice(0, 3).map((x) => Number.parseInt(x, 10) || 0);
  const a = parse(candidate);
  const b = parse(current);
  for (let i = 0; i < 3; i++) {
    const d = (a[i] ?? 0) - (b[i] ?? 0);
    if (d) return d > 0;
  }
  return false;
}

export interface Release {
  version: string;
  page: string;
  assets: { name: string; url: string }[];
}

export async function latestRelease(fetcher: typeof fetch = fetch): Promise<Release | null> {
  const r = await fetcher(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`GitHub ${r.status}`);
  const j = (await r.json()) as { tag_name?: unknown; html_url?: unknown; assets?: { name?: unknown; browser_download_url?: unknown }[] };
  if (typeof j.tag_name !== 'string') return null;
  return {
    version: j.tag_name.replace(/^v/, ''),
    page: typeof j.html_url === 'string' ? j.html_url : RELEASES_URL,
    assets: (j.assets ?? []).flatMap((a) => (typeof a.name === 'string' && typeof a.browser_download_url === 'string' ? [{ name: a.name, url: a.browser_download_url }] : [])),
  };
}
