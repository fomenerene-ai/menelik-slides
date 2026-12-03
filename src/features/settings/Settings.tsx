import { useState } from 'react';
import Anthropic from '@anthropic-ai/sdk';
import { useStore } from '../../core/store';
import { IMAGE_MODELS, MODELS } from '../../core/settings';
import { brandTheme, DEFAULT_BRAND, FONT_CHOICES, type Brand } from '../../core/themes';
import { FRAME_PRESETS } from '../../core/templates';
import { imageFileToDataUrl } from '../../ui/media';
import { ScaledFrame } from '../../ui/FrameView';
import { pickFile } from '../../ui/hooks';
import { listDecks, saveDeck } from '../../core/db';
import { saveBlob } from '../../platform/save';
import { platform } from '../../platform/index';

const whereKeys = () => (platform.secrets ? `dans le ${platform.secrets.label}` : 'dans ce navigateur');
import { deckFromJson, FILE_FORMAT } from '../../core/io';

export function SettingsPage() {
  const settings = useStore((s) => s.settings);
  const { setSettings, go } = useStore.getState();
  const [key, setKey] = useState(settings.apiKey);
  const [test, setTest] = useState('');
  const [msg, setMsg] = useState('');
  const brand = settings.brand;
  const setBrand = (p: Partial<Brand>) => setSettings({ brand: { ...brand, ...p } });

  const testKey = async () => {
    setTest('Test en cours…');
    try {
      const c = new Anthropic({ apiKey: key.trim(), dangerouslyAllowBrowser: true, maxRetries: 0 });
      await c.models.retrieve(settings.model);
      setTest('✓ Clé valide, modèle accessible.');
    } catch (e) {
      setTest(e instanceof Anthropic.AuthenticationError ? '✕ Clé refusée.' : e instanceof Anthropic.NotFoundError ? '✕ Modèle introuvable pour cette clé.' : '✕ Test impossible (connexion ?).');
    }
  };

  const backupAll = async () => {
    const decks = await listDecks();
    const blob = new Blob([JSON.stringify({ format: FILE_FORMAT, decks }, null, 2)], { type: 'application/json' });
    void saveBlob(blob, `menelik-slides-sauvegarde-${new Date().toISOString().slice(0, 10)}.json`);
  };

  const restore = async () => {
    setMsg('');
    const f = await pickFile('.json,application/json');
    if (!f) return;
    try {
      const raw = JSON.parse(await f.text()) as { decks?: unknown[] };
      const items = Array.isArray(raw.decks) ? raw.decks : [raw];
      let n = 0;
      for (const it of items) {
        await saveDeck(deckFromJson(JSON.stringify(it)));
        n++;
      }
      setMsg(`${n} présentation${n > 1 ? 's' : ''} importée${n > 1 ? 's' : ''}.`);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Import impossible.');
    }
  };

  const [preview] = useState(() => (FRAME_PRESETS.find((p) => p.id === 'cards') ?? FRAME_PRESETS[0])!.make());

  return (
    <>
      <header className="top">
        <button className="btn ghost" onClick={() => go({ name: 'home' })}>Retour</button>
        <h1 className="grow">Réglages</h1>
      </header>
      <main className="page" style={{ maxWidth: 820, display: 'grid', gap: 20 }}>
        <section className="card">
          <h2 style={{ marginTop: 0 }}>Intelligence artificielle</h2>
          <label className="field">
            <span>Clé API Anthropic</span>
            <input type="password" autoComplete="off" value={key} placeholder="sk-ant-…" onChange={(e) => setKey(e.target.value)} />
          </label>
          <div className="row">
            <button className="btn primary" onClick={() => { setSettings({ apiKey: key.trim() }); setTest('Clé enregistrée.'); }}>Enregistrer</button>
            <button className="btn" onClick={testKey} disabled={!key.trim()}>Tester</button>
            {settings.apiKey && <button className="btn danger" onClick={() => { setKey(''); setSettings({ apiKey: '' }); setTest('Clé effacée.'); }}>Effacer</button>}
            <span className="muted small">{test}</span>
          </div>
          <p className="note" style={{ marginTop: 14 }}>
            Crée une clé dédiée sur console.anthropic.com et fixe une limite de dépense mensuelle. La clé est rangée {whereKeys()} : elle n’est jamais exportée et n’est envoyée qu’à api.anthropic.com.
            Une présentation de 12 slides coûte en général quelques centimes.
          </p>
          <div className="row">
            <label className="field grow">
              <span>Modèle</span>
              <select value={settings.model} onChange={(e) => setSettings({ model: e.target.value })}>
                {MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </label>
            <label className="field grow">
              <span>Profondeur de réflexion</span>
              <select value={settings.effort} onChange={(e) => setSettings({ effort: e.target.value as typeof settings.effort })}>
                <option value="low">Rapide</option>
                <option value="medium">Équilibrée</option>
                <option value="high">Approfondie (plus lente)</option>
              </select>
            </label>
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Images</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            Les illustrations dessinées par Claude utilisent ta clé Anthropic. Les deux clés ci-dessous sont facultatives, rangées {whereKeys()}, et ne
            sont envoyées qu’à leur service.
          </p>
          <KeyField
            label="Clé d’accès Unsplash (photos libres)"
            hint="Gratuite : unsplash.com/developers, crée une application et copie son « Access Key »."
            value={settings.unsplashKey ?? ''}
            placeholder="Access Key"
            onSave={(v) => setSettings({ unsplashKey: v })}
          />
          <KeyField
            label="Clé API OpenAI (images générées)"
            hint="platform.openai.com, avec une limite de dépense. Chaque image est facturée par OpenAI."
            value={settings.openaiKey ?? ''}
            placeholder="sk-…"
            onSave={(v) => setSettings({ openaiKey: v })}
          />
          <div className="row">
            <label className="field grow">
              <span>Modèle d’images OpenAI</span>
              <select value={settings.openaiModel ?? IMAGE_MODELS[0]?.id} onChange={(e) => setSettings({ openaiModel: e.target.value })}>
                {IMAGE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="field grow">
              <span>Qualité</span>
              <select value={settings.openaiQuality ?? 'medium'} onChange={(e) => setSettings({ openaiQuality: e.target.value as 'low' | 'medium' | 'high' })}>
                <option value="low">Brouillon (moins cher)</option>
                <option value="medium">Standard</option>
                <option value="high">Haute</option>
              </select>
            </label>
          </div>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Ma charte graphique</h2>
          <p className="muted">Utilisée par le thème « Ma charte ».</p>
          <div className="row" style={{ alignItems: 'flex-start' }}>
            <div className="grow" style={{ minWidth: 260 }}>
              <div className="row">
                {([['primary', 'Principale'], ['accent', 'Accent'], ['background', 'Fond'], ['text', 'Texte']] as const).map(([k, label]) => (
                  <label key={k} className="field">
                    <span>{label}</span>
                    <input type="color" value={brand[k]} onChange={(e) => setBrand({ [k]: e.target.value.toUpperCase() })} />
                  </label>
                ))}
              </div>
              <div className="row">
                <label className="field grow">
                  <span>Police des titres</span>
                  <select value={brand.headingFont} onChange={(e) => setBrand({ headingFont: e.target.value })}>
                    {FONT_CHOICES.map((f) => <option key={f}>{f}</option>)}
                  </select>
                </label>
                <label className="field grow">
                  <span>Police du texte</span>
                  <select value={brand.bodyFont} onChange={(e) => setBrand({ bodyFont: e.target.value })}>
                    {FONT_CHOICES.map((f) => <option key={f}>{f}</option>)}
                  </select>
                </label>
              </div>
              <div className="row">
                <button className="btn sm" onClick={async () => { const f = await pickFile('image/*'); if (f) setBrand({ logo: await imageFileToDataUrl(f, 600) }); }}>
                  {brand.logo ? 'Changer le logo' : 'Ajouter un logo'}
                </button>
                {brand.logo && <button className="btn sm danger" onClick={() => setBrand({ logo: undefined })}>Retirer le logo</button>}
                <button className="btn sm ghost" onClick={() => setSettings({ brand: DEFAULT_BRAND })}>Réinitialiser</button>
              </div>
              <p className="muted small">Polices Arial, Georgia, Calibri, Garamond et Trebuchet : affichées si installées sur l’appareil. Dans PowerPoint, la police doit exister sur l’ordinateur qui ouvre le fichier.</p>
            </div>
            <div style={{ width: 300 }}>
              <ScaledFrame width={300} frame={preview} theme={brandTheme(brand)} page={2} logo={brand.logo} footer={settings.footer} thumb />
            </div>
          </div>
          <label className="field" style={{ marginTop: 10 }}>
            <span>Pied de page par défaut des nouvelles présentations</span>
            <input value={settings.footer} placeholder="Ton nom · Université / Entreprise" onChange={(e) => setSettings({ footer: e.target.value })} />
          </label>
        </section>

        <section className="card">
          <h2 style={{ marginTop: 0 }}>Sauvegarde</h2>
          <p className="muted">
            {platform.files
              ? `Tes présentations sont des fichiers .menelik (par défaut dans ${platform.files.where}). Les brouillons non enregistrés restent dans l’application : exporte-les ici si besoin.`
              : 'Les présentations sont stockées dans ce navigateur. Vider les données du site les efface : sauvegarde régulièrement.'}
          </p>
          <div className="row">
            <button className="btn" onClick={backupAll}>Exporter toutes les présentations</button>
            <button className="btn" onClick={restore}>Importer une sauvegarde</button>
          </div>
          {msg && <p className="note" style={{ marginTop: 12 }}>{msg}</p>}
        </section>
      </main>
    </>
  );
}

function KeyField({ label, hint, value, placeholder, onSave }: { label: string; hint: string; value: string; placeholder: string; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const [msg, setMsg] = useState('');
  return (
    <div style={{ marginBottom: 14 }}>
      <label className="field">
        <span>{label}</span>
        <input type="password" autoComplete="off" value={v} placeholder={placeholder} onChange={(e) => setV(e.target.value)} />
      </label>
      <div className="row">
        <button className="btn" disabled={v.trim() === value} onClick={() => (onSave(v.trim()), setMsg(v.trim() ? 'Clé enregistrée.' : 'Clé effacée.'))}>
          Enregistrer
        </button>
        {value && (
          <button className="btn danger" onClick={() => (setV(''), onSave(''), setMsg('Clé effacée.'))}>
            Effacer
          </button>
        )}
        <span className="muted small">{msg || hint}</span>
      </div>
    </div>
  );
}
