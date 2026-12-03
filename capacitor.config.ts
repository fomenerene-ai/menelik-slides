import type { CapacitorConfig } from '@capacitor/cli';

// Application Android : la même interface, servie depuis le paquet (https://localhost), hors ligne.
const config: CapacitorConfig = {
  appId: 'app.menelik.slides',
  appName: 'Menelik Slides',
  webDir: 'dist',
  backgroundColor: '#0C0D11',
  android: {
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;
