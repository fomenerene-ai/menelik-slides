import { useEffect } from 'react';
import { useStore } from './core/store';
import { Home } from './features/home/Home';
import { Wizard } from './features/wizard/Wizard';
import { Editor } from './features/editor/Editor';
import { Present } from './features/present/Present';
import { SettingsPage } from './features/settings/Settings';
import { Audience } from './features/audience/Audience';

function routeFromHash() {
  const m = location.hash.match(/^#\/join\/([\w-]+)$/);
  return m?.[1] ? { name: 'join' as const, peerId: m[1] } : null;
}

export function App() {
  const route = useStore((s) => s.route);
  const go = useStore((s) => s.go);

  useEffect(() => {
    const apply = () => {
      const r = routeFromHash();
      if (r) go(r);
    };
    apply();
    window.addEventListener('hashchange', apply);
    return () => window.removeEventListener('hashchange', apply);
  }, [go]);

  switch (route.name) {
    case 'home':
      return <Home />;
    case 'wizard':
      return <Wizard />;
    case 'editor':
      return <Editor />;
    case 'present':
      return <Present start={route.start} />;
    case 'settings':
      return <SettingsPage />;
    case 'join':
      return <Audience peerId={route.peerId} />;
  }
}
