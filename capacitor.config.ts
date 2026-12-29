import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'io.beldex.lws.mobile',
  appName: 'Beldex Wallet',
  webDir: 'dist',
  // Capacitor's native layer logs every plugin call with its arguments in
  // debug builds. With CapacitorHttp on, that puts the wallet address and
  // private view key from each server request into the system log.
  loggingBehavior: 'none',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#0B0B0B',
    },
    // Route WebView fetch/XHR through the native HTTP stack. The LWS server
    // sends no CORS headers (the web build needs a dev proxy for the same
    // reason), and native requests are not subject to CORS at all.
    CapacitorHttp: {
      enabled: true,
    },
  },
};

export default config;
