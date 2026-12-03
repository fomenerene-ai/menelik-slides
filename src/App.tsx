import { useEffect } from 'react';
import { useStore } from './core/store';
import { Home } from './features/home/Home';
import { Wizard } from './features/wizard/Wizard';
import { Editor } from './features/editor/Editor';
import { Present } from './features/present/Present';
import { SettingsPage } from './features/settings/Settings';
import { Audience } from './features/audience/Audience';
import { Remote } from './features/remote/Remote';
import { getDeck } from './core/db';
import { NativeShell } from './platform/NativeShell';

function routeFromHash() {
  const m = location.hash.match(/^#\/join\/([\w-]+)$/);
  if (m?.[1]) return { name: 'join' as const, peerId: m[1] };
  const r = location.hash.match(/^#\/remote\/([\w-]+)\/([\w-]+)$/);
  if (r?.[1] && r[2]) return { name: 'remote' as const, peerId: r[1], token: r[2] };
  return null;
}

/** Fenêtre du public ouverte par la console : charge la présentation enregistrée. */
async function openScreen(): Promise<boolean> {
  const m = location.hash.match(/^#\/screen\/([\w-]+)\/(\d+)$/);
  if (!m?.[1]) return false;
  const deck = await getDeck(m[1]);
  if (!deck) return false;
  const { openDeck, go } = useStore.getState();
  openDeck(deck);
  go({ name: 'present', deckId: deck.id, start: Number(m[2] ?? 0), mode: 'audience' });
  return true;
}

export function App() {
  const go = useStore((s) => s.go);

  useEffect(() => {
    const apply = () => {
      const r = routeFromHash();
      if (r) go(r);
      else void openScreen();
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [go]);

  return (
    <>
      <Screen />
      <NativeShell />
    </>
  );
}

function Screen() {
  const route = useStore((s) => s.route);
  switch (route.name) {
    case 'home':
      return <Home />;
    case 'wizard':
      return <Wizard />;
    case 'editor':
      return <Editor />;
    case 'present':
      return <Present key={route.mode ?? 'normal'} start={route.start} mode={route.mode} />;
    case 'settings':
      return <SettingsPage />;
    case 'join':
      return <Audience peerId={route.peerId} />;
    case 'remote':
      return <Remote peerId={route.peerId} token={route.token} />;
    default:
      return null;
  }
}
