import { Routes } from '@angular/router';
import { homeMatcher } from './core/nav';

/** False in a production build: what it guards is left out of the bundle. */
declare const ngDevMode: unknown;

const journal = () => import('./pages/journal').then((m) => m.Journal);
const correspondences = () => import('./pages/correspondences').then((m) => m.Correspondences);
const observatory = () => import('./pages/observatory').then((m) => m.Observatory);
const schools = () => import('./pages/schools').then((m) => m.Schools);
const profile = () => import('./pages/profile').then((m) => m.ProfilePage);

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'oggi' },
  { matcher: homeMatcher, data: { home: true }, loadComponent: () => import('./pages/home').then((m) => m.Home), title: 'Dendera' },
  { path: 'osservatorio', loadComponent: observatory, title: 'Dendera · Osservatorio' },
  { path: 'osservatorio/:section', loadComponent: observatory, title: 'Dendera · Osservatorio' },
  { path: 'osservatorio/:section/:instrument', loadComponent: observatory, title: 'Dendera · Osservatorio' },
  { path: 'scuole', loadComponent: schools, title: 'Dendera · Scuole' },
  { path: 'scuole/:id', loadComponent: schools, title: 'Dendera · Scuole' },
  { path: 'scuole/:id/:rule', loadComponent: schools, title: 'Dendera · Scuole' },
  { path: 'diario', loadComponent: journal, title: 'Dendera · Diario' },
  { path: 'diario/chi-ci-azzecca', loadComponent: correspondences, title: 'Dendera · Chi ci azzecca' },
  { path: 'diario/chi-ci-azzecca/:id', loadComponent: correspondences, title: 'Dendera · Chi ci azzecca' },
  { path: 'diario/:date', loadComponent: journal, title: 'Dendera · Diario' },
  { path: 'profilo', loadComponent: profile, title: 'Dendera · Profilo' },
  { path: 'profilo/:section', loadComponent: profile, title: 'Dendera · Profilo' },
  ...(ngDevMode
    ? [
        { path: 'debug/icone', loadComponent: () => import('./pages/debug-icons').then((m) => m.DebugIcons), title: 'Dendera · Debug' },
        { path: 'debug/tema', loadComponent: () => import('./pages/debug-theme').then((m) => m.DebugTheme), title: 'Dendera · Debug' },
      ]
    : []),
  { path: '**', redirectTo: 'oggi' },
];
