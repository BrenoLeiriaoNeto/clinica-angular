import { Routes } from '@angular/router';

export const consultasRoutes: Routes = [
  {
    path: '',
    loadComponent: () => import('./pages/consultas/consultas').then((m) => m.ConsultasPage),
  },
];
