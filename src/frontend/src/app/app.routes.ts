import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./pages/home').then((m) => m.Home), title: 'Dendera' },
  { path: 'osservatorio', loadComponent: () => import('./pages/observatory').then((m) => m.Observatory), title: 'Dendera · Osservatorio' },
  { path: 'scuole', loadComponent: () => import('./pages/schools').then((m) => m.Schools), title: 'Dendera · Scuole' },
  { path: 'scuole/:id', loadComponent: () => import('./pages/schools').then((m) => m.Schools), title: 'Dendera · Scuole' },
  { path: 'diario', loadComponent: () => import('./pages/journal').then((m) => m.Journal), title: 'Dendera · Diario' },
  { path: 'profilo', loadComponent: () => import('./pages/profile').then((m) => m.ProfilePage), title: 'Dendera · Profilo' },
  { path: '**', redirectTo: '' },
];
