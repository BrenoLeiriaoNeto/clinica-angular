import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { MedicoDashboard } from './medico-dashboard';

describe('MedicoDashboard', () => {
  let fixture: ComponentFixture<MedicoDashboard>;
  let httpMock: HttpTestingController;
  let router: Router;

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  const makeAgendamento = (overrides: Partial<Agendamento>): Agendamento => ({
    id: 'ag-default',
    paciente_id: 'pac-1',
    medico_id: mockMedico.id,
    data_hora_inicio: new Date(2026, 10, 30, 10, 0, 0).toISOString(),
    data_hora_fim: new Date(2026, 10, 30, 10, 30, 0).toISOString(),
    status: 'CONFIRMADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: 'Retorno cardiológico',
    classificacao_triagem: 'MUITO_URGENTE',
    notas_triagem: 'Pressão arterial elevada',
    criado_em: new Date(2026, 10, 30, 8, 0, 0).toISOString(),
    atualizado_em: new Date(2026, 10, 30, 8, 0, 0).toISOString(),
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'lucas@medicore.com',
      documento: '***.482.910-**',
      telefone: '(11) 99123-4567',
      data_nascimento: '1994-05-18',
    },
    ...overrides,
  });

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockMedico);

    await TestBed.configureTestingModule({
      imports: [MedicoDashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    router = TestBed.inject(Router);
    fixture = TestBed.createComponent(MedicoDashboard);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('exibe estado vazio quando não há pacientes na fila de hoje e recarrega com tratamento de erro', () => {
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'GET',
      )
      .flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr. Henrique');
    expect(el.textContent).toContain('Nenhum paciente agendado na sua fila para hoje.');
    expect(el.querySelector('.spotlight-card')).toBeNull();

    const refreshBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Atualizar'),
    );
    expect(refreshBtn).toBeTruthy();
    refreshBtn!.click();

    httpMock
      .expectOne(
        (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'GET',
      )
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar a agenda médica.',
    );
  });

  it('destaca próximo paciente confirmado com prioridade alta e navega para /receituarios ao clicar em Chamar e Atender', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 9, 30, 0));
    TestBed.inject(ClockService).sync();

    try {
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      fixture.detectChanges();
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
        .flush([
          makeAgendamento({ id: 'ag-confirmado', status: 'CONFIRMADO' }),
          makeAgendamento({
            id: 'ag-concluido',
            status: 'CONCLUIDO',
            classificacao_triagem: 'NAO_URGENTE',
            data_hora_inicio: new Date(2026, 10, 30, 8, 30, 0).toISOString(),
            data_hora_fim: new Date(2026, 10, 30, 9, 0, 0).toISOString(),
          }),
          makeAgendamento({
            id: 'ag-outro-medico',
            medico_id: 'outro-med',
            paciente: { ...makeAgendamento({}).paciente!, nome_completo: 'Paciente Outro' },
          }),
        ]);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.textContent).toContain('Próximo paciente pronto na recepção');
      expect(el.textContent).toContain('1 com prioridade alta (Manchester)');
      expect(el.textContent).not.toContain('Paciente Outro');

      const startBtn = Array.from(
        el.querySelectorAll<HTMLButtonElement>('.spotlight-card button'),
      ).find((b) => b.textContent?.includes('Chamar e Atender'));
      expect(startBtn).toBeTruthy();
      startBtn!.click();

      expect(navigateSpy).toHaveBeenCalledWith(['/receituarios'], {
        queryParams: { agendamentoId: 'ag-confirmado' },
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it('prioriza consulta EM_ATENDIMENTO no card de destaque com botão Retomar Consulta', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 30, 9, 30, 0));
    TestBed.inject(ClockService).sync();

    try {
      const navigateSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

      fixture.detectChanges();
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
        .flush([
          makeAgendamento({
            id: 'ag-em-curso',
            status: 'EM_ATENDIMENTO',
            paciente: { ...makeAgendamento({}).paciente!, nome_completo: 'Fernanda Souza' },
          }),
          makeAgendamento({
            id: 'ag-espera',
            status: 'CONFIRMADO',
            paciente: { ...makeAgendamento({}).paciente!, nome_completo: 'Lucas Mendes' },
          }),
        ]);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.spotlight-card')?.textContent).toContain('Consulta em andamento');
      expect(el.querySelector('.spotlight-card')?.textContent).toContain('Fernanda Souza');

      const resumeBtn = Array.from(
        el.querySelectorAll<HTMLButtonElement>('.spotlight-card button'),
      ).find((b) => b.textContent?.includes('Retomar Consulta'));
      expect(resumeBtn).toBeTruthy();
      resumeBtn!.click();

      expect(navigateSpy).toHaveBeenCalledWith(['/receituarios'], {
        queryParams: { agendamentoId: 'ag-em-curso' },
      });
    } finally {
      vi.useRealTimers();
    }
  });
});
