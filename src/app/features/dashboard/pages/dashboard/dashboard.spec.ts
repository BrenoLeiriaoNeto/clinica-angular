import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { computed, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile, UserRole } from '../../../../core/models/auth.model';
import { Agendamento, MedicoResumo } from '../../../agendamentos/models/agendamento.model';
import { DashboardPage } from './dashboard';

describe('DashboardPage (Integração)', () => {
  let fixture: ComponentFixture<DashboardPage>;
  let httpMock: HttpTestingController;
  let userSignal: ReturnType<typeof signal<UserProfile | null>>;

  const mockRecepcionista: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'recepcao@medicore.com',
    fullName: 'Camila Andrade',
    role: 'RECEPCIONISTA',
  };

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  const mockMedicos: MedicoResumo[] = [
    {
      id: mockMedico.id,
      nome_completo: mockMedico.fullName,
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
    {
      id: '55555555-5555-5555-5555-555555555555',
      nome_completo: 'Dra. Beatriz Alencar',
      especialidade: 'Dermatologia',
      documento: 'CRM-SP 192.410',
      ativo: true,
    },
  ];

  const todayAt = (hour: number, minute: number): string => {
    const now = new Date();
    return new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate(),
      hour,
      minute,
      0,
    ).toISOString();
  };

  const mockAgendamentos: Agendamento[] = [
    {
      id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: mockMedico.id,
      data_hora_inicio: todayAt(10, 0),
      data_hora_fim: todayAt(10, 30),
      status: 'CONFIRMADO',
      motivo_alteracao: null,
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: 'Retorno cardiológico',
      classificacao_triagem: 'MUITO_URGENTE',
      notas_triagem: 'Pressão arterial elevada',
      criado_em: todayAt(8, 0),
      atualizado_em: todayAt(8, 0),
      paciente: {
        id: 'pac-1',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
      medico: {
        id: mockMedico.id,
        nome_completo: mockMedico.fullName,
        especialidade: 'Cardiologia',
        documento: 'CRM-SP 148.920',
      },
    },
    {
      id: 'ag-2',
      paciente_id: 'pac-2',
      medico_id: '55555555-5555-5555-5555-555555555555',
      data_hora_inicio: todayAt(14, 0),
      data_hora_fim: todayAt(14, 30),
      status: 'REAGENDAMENTO_SOLICITADO',
      motivo_alteracao: 'Reunião inesperada no trabalho',
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: null,
      classificacao_triagem: null,
      notas_triagem: null,
      criado_em: todayAt(8, 0),
      atualizado_em: todayAt(8, 0),
      paciente: {
        id: 'pac-2',
        nome_completo: 'Mariana Costa',
        email: 'mariana@medicore.com',
        documento: '529.982.247-25',
        telefone: '(11) 98888-1122',
        data_nascimento: '1991-03-10',
      },
      medico: {
        id: '55555555-5555-5555-5555-555555555555',
        nome_completo: 'Dra. Beatriz Alencar',
        especialidade: 'Dermatologia',
        documento: 'CRM-SP 192.410',
      },
    },
  ];

  beforeEach(async () => {
    userSignal = signal<UserProfile | null>(mockRecepcionista);
    const roleSignal = computed<UserRole | null>(() => userSignal()?.role ?? null);

    await TestBed.configureTestingModule({
      imports: [DashboardPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
            currentRole: roleSignal,
            hasAnyRole: (roles: UserRole[]) => {
              const role = roleSignal();
              return role ? roles.includes(role) : false;
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DashboardPage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renderiza a Torre de Controle para RECEPCIONISTA com médicos, linha do tempo e solicitações', () => {
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO',
      )
      .flush(mockMedicos);

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush(mockAgendamentos);

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.PACIENTE',
      )
      .flush([]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Camila');
    expect(el.textContent).toContain('Médicos Agora');
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).toContain('Dra. Beatriz Alencar');
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Reunião inesperada no trabalho');

    const medicoFilter = el.querySelector('#dash-medico-filter') as HTMLSelectElement | null;
    expect(medicoFilter).toBeTruthy();
    medicoFilter!.value = mockMedico.id;
    medicoFilter!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.querySelectorAll('app-timeline-appointment-card').length).toBe(1);
  });

  it('renderiza o Painel Clínico para MEDICO filtrando apenas seus pacientes e sem carregar perfis', () => {
    userSignal.set(mockMedico);
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush(mockAgendamentos);

    httpMock.expectNone((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr. Henrique');
    expect(el.textContent).toContain('Próximo paciente pronto na recepção');
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Muito Urgente (Laranja)');
    expect(el.textContent).not.toContain('Mariana Costa');
    expect(el.textContent).not.toContain('Médicos Agora');
  });

  it('não renderiza nenhum dashboard nem dispara requisições HTTP para perfis fora de recepção/médico', () => {
    userSignal.set({
      id: '33333333-3333-3333-3333-333333333333',
      email: 'estoque@medicore.com',
      fullName: 'Roberto Silva',
      role: 'GERENTE_ESTOQUE',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('app-recepcao-dashboard')).toBeNull();
    expect(el.querySelector('app-medico-dashboard')).toBeNull();
  });
});
