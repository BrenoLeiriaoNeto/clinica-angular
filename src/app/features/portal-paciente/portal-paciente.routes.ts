import { Routes } from '@angular/router';

export const portalPacienteRoutes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'meu-portal',
  },
  {
    path: 'meu-portal',
    loadComponent: () => import('./pages/meu-portal/meu-portal').then((m) => m.MeuPortalPage),
  },
  {
    path: 'minhas-consultas',
    loadComponent: () =>
      import('./pages/minhas-consultas/minhas-consultas').then((m) => m.MinhasConsultasPage),
  },
  {
    path: 'meus-receituarios',
    data: {
      title: 'Meus Receituários',
      description: 'Visualização de receitas ativas e solicitação de reemissão (Parte 2)',
    },
    loadComponent: () =>
      import('../../core/layout/feature-placeholder/feature-placeholder').then(
        (m) => m.FeaturePlaceholder,
      ),
  },
];
