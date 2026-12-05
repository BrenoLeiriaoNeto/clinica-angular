import { Routes } from '@angular/router';
import { authGuard, guestGuard, roleGuard } from './core/auth/auth.guards';
import { MainLayout } from './core/layout/main-layout/main-layout';
import { inject } from '@angular/core';
import { AuthService } from './core/auth/auth.service';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'login' },
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () => import('./features/auth/pages/login/login').then((module) => module.Login),
  },
  {
    path: '',
    canMatch: [() => inject(AuthService).currentUser()?.role === 'PACIENTE'],
    canActivate: [authGuard, roleGuard],
    data: { roles: ['PACIENTE'] },
    loadComponent: () =>
      import('./core/layout/patient-layout/patient-layout').then((m) => m.PatientLayout),
    loadChildren: () =>
      import('./features/portal-paciente/portal-paciente.routes').then(
        (m) => m.portalPacienteRoutes,
      ),
  },
  {
    path: '',
    component: MainLayout,
    canMatch: [() => inject(AuthService).currentUser()?.role !== 'PACIENTE'],
    canActivate: [authGuard],
    children: [
      {
        path: 'dashboard',
        canActivate: [roleGuard],
        data: {
          roles: ['RECEPCIONISTA', 'MEDICO'],
          breadcrumb: 'Dashboard',
          title: 'Dashboard Clínico',
          description: 'Visão geral de atendimentos do dia, indicadores e status da agenda.',
        },
        loadChildren: () =>
          import('./features/dashboard/dashboard.routes').then((m) => m.dashboardRoutes),
      },
      {
        path: 'agendamentos',
        canActivate: [roleGuard],
        data: {
          roles: ['RECEPCIONISTA', 'MEDICO'],
          breadcrumb: 'Agenda Médica',
          title: 'Agenda Médica',
          description: 'Gestão de consultas, confirmação de turnos e reagendamentos.',
        },
        loadChildren: () =>
          import('./features/agendamentos/agendamentos.routes').then((m) => m.agendamentosRoutes),
      },
      {
        path: 'pacientes',
        canActivate: [roleGuard],
        data: {
          roles: ['RECEPCIONISTA'],
          breadcrumb: 'Pacientes',
          title: 'Cadastro de Pacientes',
          description: 'Gerenciamento de perfis, documentos e histórico cadastral.',
        },
        loadChildren: () =>
          import('./features/pacientes/pacientes.routes').then((m) => m.pacientesRoutes),
      },
      {
        path: 'receituarios',
        canActivate: [roleGuard],
        data: {
          roles: ['MEDICO'],
          breadcrumb: 'Consultório',
          title: 'Consultas e Receituários',
          description: 'Anamnese clínica, diagnóstico estruturado e prescrições médicas.',
        },
        loadChildren: () =>
          import('./features/consultas/consultas.routes').then((m) => m.consultasRoutes),
      },
      {
        path: 'estoque',
        canActivate: [roleGuard],
        data: {
          roles: ['GERENTE_ESTOQUE', 'MEDICO'],
          breadcrumb: 'Estoque',
          title: 'Controle de Estoque',
          description: 'Monitoramento de medicamentos, alertas de reposição e solicitações.',
        },
        loadChildren: () =>
          import('./features/estoque/estoque.routes').then((m) => m.estoqueRoutes),
      },
      {
        path: 'pedidos-estoque',
        canActivate: [roleGuard],
        data: {
          roles: ['GERENTE_ESTOQUE', 'MEDICO'],
          breadcrumb: 'Pedidos de Compra',
          title: 'Pedidos de Reestoque',
          description: 'Aprovação e recebimento de pedidos de compra de medicamentos.',
        },
        loadComponent: () =>
          import('./features/estoque/pages/pedidos-estoque/pedidos-estoque').then(
            (m) => m.PedidosEstoquePage,
          ),
      },
      {
        path: 'auditoria-estoque',
        canActivate: [roleGuard],
        data: {
          roles: ['GERENTE_ESTOQUE'],
          breadcrumb: 'Auditoria de Estoque',
          title: 'Auditoria de Movimentações',
          description: 'Histórico imutável de entradas, saídas e ajustes de inventário.',
        },
        loadComponent: () =>
          import('./features/estoque/pages/auditoria-estoque/auditoria-estoque').then(
            (m) => m.AuditoriaEstoquePage,
          ),
      },
    ],
  },
  { path: '**', redirectTo: 'login' },
];
