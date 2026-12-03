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
      // plain navy, gone as soon as the page is drawn (the home page's
      // animation is the intro; no still image in front of it)
      launchShowDuration: 0,
      launchAutoHide: true,
      launchFadeOutDuration: 0,
      backgroundColor: '#0E1734',
      showSpinner: false,
    },
  },
};

export default config;
