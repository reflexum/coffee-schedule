import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.coffeeschedule.mobile',
  appName: 'CoffeeSchedule',
  webDir: 'dist',
  loggingBehavior: 'none',
  plugins: {
    SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' },
  },
  // Match the Chromium target of the Vite production build.
  android: { minWebViewVersion: 111 },
  server: { errorPath: 'startup-error.html' },
};

export default config;
