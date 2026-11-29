import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { refreshTheme } from './app/core/theme';
import { forgetPictures } from './app/core/icon-paint';
import { refreshIcons } from './app/core/icon-tune';
import { App } from './app/app';

// A look tried in /debug: the canvas, the 3D and the icons read it again.
(window as Window & { denderaLook?: () => void }).denderaLook = () => { refreshTheme(); refreshIcons(); forgetPictures(); };
bootstrapApplication(App, appConfig).catch((err) => console.error(err));

// Installable PWA: the service worker caches the shell (public/sw.js). Not on the dev server.
if ('serviceWorker' in navigator && location.port !== '4200') {
  window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => undefined));
}
