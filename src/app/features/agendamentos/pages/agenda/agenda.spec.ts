import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile, UserRole } from '../../../../core/models/auth.model';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { buildSlotRange, getNextBusinessDay } from '../../utils/agenda-rules';
import { AgendaPage } from './agenda';
import { ClockService } from '../../../../core/time/clock.service';

describe('AgendaPage (Integração)', () => {
  let fixture: ComponentFixture<AgendaPage>;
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

  const mockMedico2: MedicoResumo = {
    id: '55555555-5555-5555-5555-555555555555',
    nome_completo: 'Dra. Beatriz Alencar',
    especialidade: 'Dermatologia',
    documento: 'CRM-SP 192.410',
    ativo: true,
  };

  const mockMedicos: MedicoResumo[] = [
    {
      id: mockMedico.id,
      nome_completo: mockMedico.fullName,
      especialidade: 'Clínica Geral / Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
    mockMedico2,
  ];

  const businessDay = getNextBusinessDay();
  const slot1000 = buildSlotRange(businessDay, '10:00');
  const slot1400 = buildSlotRange(businessDay, '14:00');

  const mockAgendamentos: Agendamento[] = [
    {
      id: 'ag-1',
      paciente_id: '44444444-4444-4444-4444-444444444444',
      medico_id: mockMedico.id,
      data_hora_inicio: slot1000.start.toISOString(),
      data_hora_fim: slot1000.end.toISOString(),
      status: 'CONFIRMADO',
      motivo_alteracao: null,
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: 'Retorno cardiológico',
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'PA 14/9',
      criado_em: businessDay.toISOString(),
      atualizado_em: businessDay.toISOString(),
      paciente: {
        id: '44444444-4444-4444-4444-444444444444',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
      medico: {
        id: mockMedico.id,
        nome_completo: mockMedico.fullName,
        especialidade: 'Clínica Geral / Cardiologia',
        documento: 'CRM-SP 148.920',
      },
    },
    {
      id: 'ag-2',
      paciente_id: '44444444-4444-4444-4444-444444444444',
      medico_id: mockMedico.id,
      data_hora_inicio: slot1400.start.toISOString(),
      data_hora_fim: slot1400.end.toISOString(),
      status: 'REAGENDAMENTO_SOLICITADO',
      motivo_alteracao: 'Imprevisto no trabalho',
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: null,
      classificacao_triagem: null,
      notas_triagem: null,
      criado_em: businessDay.toISOString(),
      atualizado_em: businessDay.toISOString(),
      paciente: {
        id: '44444444-4444-4444-4444-444444444444',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
      medico: {
        id: mockMedico.id,
        nome_completo: mockMedico.fullName,
        especialidade: 'Clínica Geral / Cardiologia',
        documento: 'CRM-SP 148.920',
      },
    },
  ];

  beforeEach(async () => {
    userSignal = signal<UserProfile | null>(mockRecepcionista);

    await TestBed.configureTestingModule({
      imports: [AgendaPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
            hasAnyRole: (roles: UserRole[]) => {
              const role = userSignal()?.role;
              return role ? roles.includes(role) : false;
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AgendaPage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renderiza a grade de turnos para RECEPCIONISTA, troca de médico e exibe solicitações pendentes', () => {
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
    expect(el.textContent).toContain('Turno da Manhã');
    expect(el.textContent).toContain('Turno da Tarde');
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Urgente (Amarelo)');
    expect(el.textContent).toContain('Novo Agendamento');

    const medicoSelect = el.querySelector('#agenda-medico-select') as HTMLSelectElement | null;
    expect(medicoSelect).toBeTruthy();
    medicoSelect!.value = mockMedico2.id;
    medicoSelect!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.textContent).toContain('Dra. Beatriz Alencar');
    expect(el.textContent).not.toContain('Lucas Mendes');

    const solicitacoesTab = el.querySelector('#tab-solicitacoes') as HTMLButtonElement | null;
    expect(solicitacoesTab).toBeTruthy();
    solicitacoesTab!.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Imprevisto no trabalho');
  });

  it('mantém a agenda em modo consulta para MEDICO sem buscar pacientes nem exibir ações de recepção', () => {
    userSignal.set(mockMedico);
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

    httpMock.expectNone(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
        r.params.get('role') === 'eq.PACIENTE',
    );

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).not.toContain('Novo Agendamento');
    expect(el.querySelector('#tab-solicitacoes')).toBeNull();
  });

  it('ordena a Fila do Dia por status e prioridade Manchester, filtra por médico e exibe erros HTTP', () => {
    vi.useFakeTimers();
    const mondayAt0800 = new Date(2026, 10, 30, 8, 0, 0);
    vi.setSystemTime(mondayAt0800);
    TestBed.inject(ClockService).sync();

    try {
      const todaySlot10 = buildSlotRange(mondayAt0800, '10:00');
      const todaySlot1030 = buildSlotRange(mondayAt0800, '10:30');

      const agPoucoUrgente: Agendamento = {
        ...mockAgendamentos[0]!,
        id: 'ag-verde',
        medico_id: mockMedico.id,
        data_hora_inicio: todaySlot10.start.toISOString(),
        data_hora_fim: todaySlot10.end.toISOString(),
        status: 'CONFIRMADO',
        classificacao_triagem: 'POUCO_URGENTE',
        paciente: {
          ...mockAgendamentos[0]!.paciente!,
          nome_completo: 'Paciente Verde',
        },
      };

      const agEmergencia: Agendamento = {
        ...mockAgendamentos[0]!,
        id: 'ag-vermelho',
        medico_id: mockMedico2.id,
        data_hora_inicio: todaySlot1030.start.toISOString(),
        data_hora_fim: todaySlot1030.end.toISOString(),
        status: 'CONFIRMADO',
        classificacao_triagem: 'EMERGENCIA',
        paciente: {
          ...mockAgendamentos[0]!.paciente!,
          nome_completo: 'Paciente Emergencia',
        },
      };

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
        .flush([agPoucoUrgente, agEmergencia]);
      httpMock
        .expectOne(
          (r) =>
            r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
            r.params.get('role') === 'eq.PACIENTE',
        )
        .flush([]);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      (el.querySelector('#tab-fila') as HTMLButtonElement).click();
      fixture.detectChanges();

      const rows = Array.from(el.querySelectorAll('tbody tr'));
      expect(rows.length).toBe(2);
      // EMERGENCIA (prioridade 1) deve aparecer antes de POUCO_URGENTE (prioridade 4) mesmo sendo às 10:30
      expect(rows[0]?.textContent).toContain('Paciente Emergencia');
      expect(rows[1]?.textContent).toContain('Paciente Verde');

      // Filtra a fila pelo médico 1
      const queueFilter = el.querySelector('#fila-medico-filter') as HTMLSelectElement;
      queueFilter.value = mockMedico.id;
      queueFilter.dispatchEvent(new Event('change'));
      fixture.detectChanges();
      expect(el.querySelectorAll('tbody tr').length).toBe(1);
      expect(el.querySelector('tbody')?.textContent).toContain('Paciente Verde');

      // Clica em Atualizar e simula erro HTTP em agendamentos
      const refreshBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Atualizar'),
      );
      refreshBtn?.click();

      httpMock
        .expectOne(
          (r) =>
            r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
            r.params.get('role') === 'eq.MEDICO',
        )
        .flush(mockMedicos);
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
        .flush({}, { status: 500, statusText: 'Server Error' });
      httpMock
        .expectOne(
          (r) =>
            r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
            r.params.get('role') === 'eq.PACIENTE',
        )
        .flush([]);
      fixture.detectChanges();

      expect(el.querySelector('[role="alert"]')?.textContent).toContain(
        'Não foi possível carregar a agenda médica.',
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it('pré-seleciona o médico recebido pelo input medicoId e destaca atrasos na Fila do Dia', () => {
    vi.useFakeTimers();
    const mondayAt1045 = new Date(2026, 10, 30, 10, 45, 0);
    vi.setSystemTime(mondayAt1045);
    TestBed.inject(ClockService).sync();

    try {
      const todaySlot10 = buildSlotRange(mondayAt1045, '10:00');
      const overdueAg: Agendamento = {
        ...mockAgendamentos[0]!,
        id: 'ag-atrasado',
        medico_id: mockMedico2.id,
        data_hora_inicio: todaySlot10.start.toISOString(),
        data_hora_fim: todaySlot10.end.toISOString(),
        status: 'AGENDADO',
        classificacao_triagem: null,
        paciente: {
          ...mockAgendamentos[0]!.paciente!,
          nome_completo: 'Paciente Atrasado',
        },
      };

      fixture.componentRef.setInput('medicoId', mockMedico2.id);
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
        .flush([overdueAg]);
      httpMock
        .expectOne(
          (r) =>
            r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
            r.params.get('role') === 'eq.PACIENTE',
        )
        .flush([]);

      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const gradeHeading = el.querySelector('.agenda-slots-panel h2')?.textContent ?? '';
      expect(gradeHeading).toContain('Dra. Beatriz Alencar');
      expect(gradeHeading).not.toContain('Dr. Henrique Vasconcelos');

      el.querySelector<HTMLButtonElement>('#tab-fila')?.click();
      fixture.detectChanges();

      expect(el.textContent).toContain('Paciente Atrasado');
      expect(el.querySelector('.overdue-pill')?.textContent).toContain('Atrasado há 45 min');
    } finally {
      vi.useRealTimers();
    }
  });
});
