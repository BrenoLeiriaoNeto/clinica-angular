import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { AuthService } from '../../../core/auth/auth.service';
import { UserProfile } from '../../../core/models/auth.model';
import { ClockService } from '../../../core/time/clock.service';
import { Agendamento } from '../../agendamentos/models/agendamento.model';
import { PortalPacienteService } from './portal-paciente.service';

describe('PortalPacienteService', () => {
  let service: PortalPacienteService;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockUser: UserProfile = {
    id: 'pac-1',
    email: 'paciente@medicore.com',
    fullName: 'Lucas Mendes',
    role: 'PACIENTE',
  };

  const mockFutureAg: Agendamento = {
    id: 'ag-fut',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-12-10T14:00:00Z',
    data_hora_fim: '2026-12-10T14:30:00Z',
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: '2026-12-05T10:00:00Z',
    atualizado_em: '2026-12-05T10:00:00Z',
  };

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 5, 11, 0, 0));

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { currentUser: signal<UserProfile | null>(mockUser).asReadonly() },
        },
      ],
    });

    TestBed.inject(ClockService).sync();
    service = TestBed.inject(PortalPacienteService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('carrega dados do portal e separa próximas consultas de histórico e estatísticas de receitas', () => {
    service.loadPortalData().subscribe();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([
        mockFutureAg,
        {
          ...mockFutureAg,
          id: 'ag-past',
          status: 'CONCLUIDO',
          data_hora_inicio: '2026-11-20T14:00:00Z',
          data_hora_fim: '2026-11-20T14:30:00Z',
        },
      ]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/consultas` && r.method === 'GET')
      .flush([
        {
          id: 'cons-past',
          agendamento_id: 'ag-past',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          queixa_evolucao: 'Rotina',
          diagnostico: 'Exames normais',
          cid_codigo: 'Z00.0',
          conduta_orientacoes: 'Retorno anual',
          iniciada_em: '2026-11-20T14:00:00Z',
          finalizada_em: '2026-11-20T14:25:00Z',
          criado_em: '2026-11-20T14:00:00Z',
          atualizado_em: '2026-11-20T14:25:00Z',
        },
      ]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/perfis` && r.method === 'GET')
      .flush([
        {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: 'CRM-SP 148.920',
        },
      ]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([
        {
          id: 'r-1',
          consulta_id: 'cons-past',
          emitido_em: '2026-11-20T14:25:00Z',
          validade_ate: '2026-12-20T14:25:00Z',
          status: 'ATIVO',
        },
        {
          id: 'r-2',
          consulta_id: 'cons-old',
          emitido_em: '2026-10-01T14:25:00Z',
          validade_ate: '2026-10-31T14:25:00Z',
          status: 'VENCIDO',
        },
      ]);

    expect(service.proximaConsulta()?.id).toBe('ag-fut');
    expect(service.historicoConsultas().length).toBe(1);
    expect(service.historicoConsultas()[0]?.consulta?.diagnostico).toBe('Exames normais');
    expect(service.receituariosStats()).toEqual({
      total: 2,
      ativos: 1,
      vencidos: 1,
      emReemissao: 0,
    });
  });

  it('consulta disponibilidade via RPC segura e agenda nova consulta', () => {
    service.loadHorariosOcupados('med-1', '2026-12-07').subscribe();
    httpMock
      .expectOne(
        (r) => r.url === `${restUrl}/rpc/listar_horarios_ocupados_medico` && r.method === 'POST',
      )
      .flush([]);

    service.agendarConsulta('med-1', '2026-12-07', '14:30', 'Check-up anual').subscribe();
    const postReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/agendamentos` && r.method === 'POST',
    );
    expect(postReq.request.body.paciente_id).toBe('pac-1');
    expect(postReq.request.body.status).toBe('AGENDADO');
    postReq.flush([mockFutureAg]);

    expect(service.agendamentos().length).toBe(1);
  });

  it('envia solicitação de reagendamento via PATCH com status REAGENDAMENTO_SOLICITADO', () => {
    service
      .solicitarReagendamento('ag-fut', '2026-12-11', '15:00', 'Compromisso de trabalho')
      .subscribe();

    const patchReq = httpMock.expectOne(
      (r) =>
        r.url === `${restUrl}/agendamentos` &&
        r.method === 'PATCH' &&
        r.params.get('id') === 'eq.ag-fut',
    );
    expect(patchReq.request.body.status).toBe('REAGENDAMENTO_SOLICITADO');
    expect(patchReq.request.body.motivo_alteracao).toBe('Compromisso de trabalho');
    patchReq.flush([{ ...mockFutureAg, status: 'REAGENDAMENTO_SOLICITADO' }]);
  });
});
