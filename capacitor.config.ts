import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.custody.calendar',
  appName: 'לוח ראות',
  webDir: 'dist',
  android: {
    backgroundColor: '#0E1734',
    allowMixedContent: false,
    webContentsDebuggingEnabled: false,
  },
  plugins: {
    SystemBars: {
      insetsHandling: 'css',
      initialViewportFitValueHint: 'cover',
    },
    SplashScreen: {
      launchShowDuration: 600,
      launchAutoHide: true,
      launchFadeOutDuration: 250,
      backgroundColor: '#0E1734',
      showSpinner: false,
    },
  },
};

export default config;
