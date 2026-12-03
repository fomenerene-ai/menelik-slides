import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { isNewer, latestRelease } from '../../src/platform/release';
import { onCommand, runCommand } from '../../src/platform/commands';
import { deckFromJson, deckToJson } from '../../src/core/io';
import { newDeck, newFrame } from '../../src/core/model';
import { attachSecretStore, DEFAULT_SETTINGS, storeSettings } from '../../src/core/settings';

describe('versions', () => {
  it('compare les numéros', () => {
    expect(isNewer('1.0.1', '1.0.0')).toBe(true);
    expect(isNewer('v1.10.0', '1.9.9')).toBe(true);
    expect(isNewer('1.0.0', '1.0.0')).toBe(false);
    expect(isNewer('0.9.0', '1.0.0')).toBe(false);
  });

  it('lit la dernière publication GitHub', async () => {
    const fake = (async () =>
      new Response(JSON.stringify({ tag_name: 'v1.2.0', html_url: 'https://github.com/x/y/releases/tag/v1.2.0', assets: [{ name: 'Menelik-Slides-1.2.0-android.apk', browser_download_url: 'https://github.com/x/y/a.apk' }, { name: 3 }] }))) as unknown as typeof fetch;
    const r = await latestRelease(fake);
    expect(r).toEqual({ version: '1.2.0', page: 'https://github.com/x/y/releases/tag/v1.2.0', assets: [{ name: 'Menelik-Slides-1.2.0-android.apk', url: 'https://github.com/x/y/a.apk' }] });
    expect(await latestRelease((async () => new Response('', { status: 404 })) as unknown as typeof fetch)).toBeNull();
  });
});

describe('commandes des menus', () => {
  it('le dernier écran monté reçoit la commande', () => {
    const got: string[] = [];
    const offA = onCommand('save', () => got.push('accueil'));
    const offB = onCommand('save', () => got.push('éditeur'));
    expect(runCommand('save')).toBe(true);
    offB();
    runCommand('save');
    offA();
    expect(runCommand('save')).toBe(false);
    expect(got).toEqual(['éditeur', 'accueil']);
  });
});

describe('fichiers .menelik', () => {
  it('garde l’identifiant à la réouverture, pas à l’import', () => {
    const d = newDeck('Bilan', 'aurore', [newFrame()]);
    const text = deckToJson(d);
    expect(deckFromJson(text, { keepId: true }).id).toBe(d.id);
    expect(deckFromJson(text).id).not.toBe(d.id);
  });
});

describe('coffre de clés', () => {
  const mem = new Map<string, string>();
  beforeEach(() => {
    mem.clear();
    globalThis.localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
      removeItem: (k: string) => void mem.delete(k),
      clear: () => mem.clear(),
      key: () => null,
      length: 0,
    } as Storage;
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: Storage }).localStorage;
  });

  it('déplace les clés en clair vers le coffre et ne les écrit plus dans le stockage du navigateur', async () => {
    const vault = new Map<string, string>([['unsplashKey', 'u-ancienne']]);
    const store = { get: async (k: string) => vault.get(k) ?? '', set: async (k: string, v: string) => void vault.set(k, v) };
    const s = await attachSecretStore(store, { ...DEFAULT_SETTINGS, apiKey: 'sk-ant-1', openaiKey: '' });
    expect(s.apiKey).toBe('sk-ant-1');
    expect(s.unsplashKey).toBe('u-ancienne');
    expect(vault.get('apiKey')).toBe('sk-ant-1');
    expect(mem.get('menelik-slides:settings')).not.toContain('sk-ant-1');
    storeSettings({ ...s, openaiKey: 'sk-oa' });
    await Promise.resolve();
    expect(vault.get('openaiKey')).toBe('sk-oa');
    expect(mem.get('menelik-slides:settings')).not.toMatch(/sk-oa|u-ancienne/);
  });
});
