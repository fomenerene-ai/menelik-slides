// Galerie de vérification visuelle (dev uniquement) : /tests/visual/gallery.html?t=<modèle>&w=<largeur>
import { createRoot } from 'react-dom/client';
import '../../src/main-fonts';
import '../../src/ui/app.css';
import '../../src/ui/frame.css';
import { DECK_TEMPLATES, FRAME_PRESETS } from '../../src/core/templates';
import { getTheme, DEFAULT_BRAND, THEME_IDS } from '../../src/core/themes';
import { ScaledFrame } from '../../src/ui/FrameView';
import { newDeck } from '../../src/core/model';

const q = new URLSearchParams(location.search);
const w = Number(q.get('w') ?? 420);
const tid = q.get('t');
const themeParam = q.get('theme');

function Gallery() {
  if (tid === 'presets') {
    const themes = themeParam ? [themeParam] : THEME_IDS;
    return (
      <div>
        {themes.map((th) => (
          <div key={th} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 12 }}>
            {FRAME_PRESETS.map((p) => (
              <ScaledFrame key={p.id} width={w} frame={p.make()} theme={getTheme(th, DEFAULT_BRAND)} page={3} footer="Pied de page" />
            ))}
          </div>
        ))}
      </div>
    );
  }
  const list = tid ? DECK_TEMPLATES.filter((t) => t.id === tid) : DECK_TEMPLATES;
  return (
    <div>
      {list.map((t) => {
        const frames = t.make();
        const theme = getTheme(themeParam ?? t.themeId, DEFAULT_BRAND);
        return (
          <div key={t.id} style={{ display: 'flex', flexWrap: 'wrap', gap: 12, padding: 12 }}>
            {frames.map((f, i) => (
              <ScaledFrame key={f.id} width={w} frame={f} theme={theme} page={i + 1} footer={newDeck(t.name).title} />
            ))}
          </div>
        );
      })}
    </div>
  );
}

createRoot(document.getElementById('root')!).render(<Gallery />);
