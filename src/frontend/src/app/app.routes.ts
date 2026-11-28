import { Routes } from '@angular/router';

/** False in a production build: what it guards is left out of the bundle. */
declare const ngDevMode: unknown;

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home').then((m) => m.Home), title: 'Dendera' },
  { path: 'osservatorio', loadComponent: () => import('./pages/observatory').then((m) => m.Observatory), title: 'Dendera · Osservatorio' },
  { path: 'scuole', loadComponent: () => import('./pages/schools').then((m) => m.Schools), title: 'Dendera · Scuole' },
  { path: 'scuole/:id', loadComponent: () => import('./pages/schools').then((m) => m.Schools), title: 'Dendera · Scuole' },
  { path: 'diario', loadComponent: () => import('./pages/journal').then((m) => m.Journal), title: 'Dendera · Diario' },
  { path: 'profilo', loadComponent: () => import('./pages/profile').then((m) => m.ProfilePage), title: 'Dendera · Profilo' },
  ...(ngDevMode ? [{ path: 'debug/icone', loadComponent: () => import('./pages/debug-icons').then((m) => m.DebugIcons), title: 'Dendera · Debug' }] : []),
  { path: '**', redirectTo: '' },
];
