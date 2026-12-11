import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';

bootstrapApplication(App, appConfig)
  .then(() => {
    const isNative = Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.());
    const isSecureContext = window.location.protocol === 'https:' || window.location.hostname === 'localhost';
    if (!isNative && isSecureContext && 'serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        void navigator.serviceWorker.register('sw.js').catch(() => {});
      });
    }
  })
  .catch((err) => console.error(err));
