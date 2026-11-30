import { Routes } from '@angular/router';

export const agendamentosRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/agenda/agenda').then((m) => m.AgendaPage),
  },
];
