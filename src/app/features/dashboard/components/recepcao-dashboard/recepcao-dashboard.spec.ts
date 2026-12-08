import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento, MedicoResumo } from '../../../agendamentos/models/agendamento.model';
import { RecepcaoDashboard } from './recepcao-dashboard';

describe('RecepcaoDashboard', () => {
  let fixture: ComponentFixture<RecepcaoDashboard>;
  let httpMock: HttpTestingController;

  const mockRecepcionista: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'recepcao@medicore.com',
    fullName: 'Camila Andrade',
    role: 'RECEPCIONISTA',
  };

  const mockMedicos: MedicoResumo[] = [
    {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
  ];

  const flushInitialLoads = (
    medicos: MedicoResumo[] = [],
    agendamentos: Agendamento[] = [],
    failAgendamentos = false,
  ): void => {
    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO',
      )
      .flush(medicos);

    const agReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`,
    );
    if (failAgendamentos) {
      agReq.flush({}, { status: 500, statusText: 'Server Error' });
    } else {
      agReq.flush(agendamentos);
    }

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.PACIENTE',
      )
      .flush([]);
  };

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockRecepcionista);

    await TestBed.configureTestingModule({
      imports: [RecepcaoDashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecepcaoDashboard);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create and load doctors, appointments, and patients on init', () => {
    fixture.detectChanges();
    flushInitialLoads();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(fixture.componentInstance).toBeTruthy();
    expect(el.textContent).toContain('Camila');
    expect(el.textContent).toContain('Nenhum médico ativo encontrado no corpo clínico.');

    const fullGridLink = el.querySelector<HTMLAnchorElement>('a.dashboard-link');
    expect(fullGridLink?.getAttribute('href')).toBe('/agendamentos');
  });

  it('exibe KPIs com alerta Manchester, chamadas ao vivo, solicitações com sugestão e abre diálogos', () => {
    vi.useFakeTimers();
    const mondayAt0930 = new Date(2026, 10, 30, 9, 30, 0);
    vi.setSystemTime(mondayAt0930);
    TestBed.inject(ClockService).sync();

    try {
      const makeAg = (overrides: Partial<Agendamento>): Agendamento => ({
        id: 'ag-default',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: new Date(2026, 10, 30, 10, 0, 0).toISOString(),
        data_hora_fim: new Date(2026, 10, 30, 10, 30, 0).toISOString(),
        status: 'AGENDADO',
        motivo_alteracao: null,
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: mondayAt0930.toISOString(),
        atualizado_em: mondayAt0930.toISOString(),
        paciente: {
          id: 'pac-1',
          nome_completo: 'Lucas Mendes',
          email: 'lucas@medicore.com',
          documento: '***.482.910-**',
          telefone: '(11) 99123-4567',
          data_nascimento: '1994-05-18',
        },
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: 'CRM-SP 148.920',
        },
        ...overrides,
      });

      const items: Agendamento[] = [
        makeAg({
          id: 'ag-live',
          status: 'EM_ATENDIMENTO',
          data_hora_inicio: new Date(2026, 10, 30, 9, 0, 0).toISOString(),
          data_hora_fim: new Date(2026, 10, 30, 9, 30, 0).toISOString(),
          paciente: { ...makeAg({}).paciente!, nome_completo: 'Ana Paula' },
        }),
        makeAg({
          id: 'ag-emerg',
          status: 'CONFIRMADO',
          classificacao_triagem: 'EMERGENCIA',
          paciente: { ...makeAg({}).paciente!, nome_completo: 'Carlos Eduardo' },
        }),
        makeAg({
          id: 'ag-agendado',
          status: 'AGENDADO',
          data_hora_inicio: new Date(2026, 10, 30, 11, 0, 0).toISOString(),
          data_hora_fim: new Date(2026, 10, 30, 11, 30, 0).toISOString(),
          paciente: { ...makeAg({}).paciente!, nome_completo: 'Beatriz Lima' },
        }),
        makeAg({
          id: 'ag-portal',
          status: 'REAGENDAMENTO_SOLICITADO',
          motivo_alteracao: 'Imprevisto no trânsito',
          horario_sugerido_paciente: new Date(2026, 11, 1, 15, 0, 0).toISOString(),
          paciente: { ...makeAg({}).paciente!, nome_completo: 'Mariana Costa' },
        }),
      ];

      fixture.detectChanges();
      flushInitialLoads(mockMedicos, items);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Bom dia, Camila');
      expect(el.textContent).toContain('Turno da Manhã em andamento');
      expect(el.textContent).toContain('1 com prioridade alta (Manchester)');
      expect(el.querySelector('.call-card')?.textContent).toContain('Ana Paula');
      expect(el.querySelector('.request-card')?.textContent).toContain('Imprevisto no trânsito');
      expect(el.querySelector('.request-card')?.textContent).toContain('Sugestão:');

      const buttons = () => Array.from(el.querySelectorAll<HTMLButtonElement>('button'));

      buttons()
        .find((b) => b.textContent?.includes('Novo Paciente'))
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('Novo Paciente');

      buttons()
        .find((b) => b.textContent?.includes('Novo Agendamento'))
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('Novo Agendamento');

      buttons()
        .find((b) => b.textContent?.includes('Check-in'))
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('Check-in e Triagem Rápida (Manchester)');

      buttons()
        .find((b) => b.textContent?.includes('Resolver'))
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('Reagendar Consulta');

      buttons()
        .find((b) => b.textContent?.includes('Desmarcar'))
        ?.click();
      fixture.detectChanges();
      expect(el.textContent).toContain('Desmarcar Consulta');
    } finally {
      vi.useRealTimers();
    }
  });

  it('exibe alerta de erro HTTP e atualiza saudação e turno de forma reativa via ClockService', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 10, 0, 0));
    const clock = TestBed.inject(ClockService);
    clock.sync();

    try {
      fixture.detectChanges();
      flushInitialLoads(mockMedicos, [], true);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('[role="alert"]')?.textContent).toContain(
        'Não foi possível carregar a agenda médica.',
      );
      expect(el.textContent).toContain('Bom dia, Camila');
      expect(el.textContent).toContain('Turno da Manhã em andamento');

      vi.setSystemTime(new Date(2026, 10, 30, 15, 0, 0));
      clock.sync();
      fixture.detectChanges();

      expect(el.textContent).toContain('Boa tarde, Camila');
      expect(el.textContent).toContain('Turno da Tarde em andamento');
    } finally {
      vi.useRealTimers();
    }
  });
});
