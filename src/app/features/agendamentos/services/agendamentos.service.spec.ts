import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { Agendamento } from '../models/agendamento.model';
import { AgendamentosService } from './agendamentos.service';
import { ClockService } from '../../../core/time/clock.service';

describe('AgendamentosService', () => {
  let service: AgendamentosService;
  let httpMock: HttpTestingController;

  const baseNow = new Date(2026, 10, 30, 8, 0, 0); // Segunda 30/11/2026 08:00
  const slot1030 = new Date(2026, 10, 30, 10, 30, 0);
  const slot1100 = new Date(2026, 10, 30, 11, 0, 0);

  const mockAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: slot1030.toISOString(),
    data_hora_fim: slot1100.toISOString(),
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: 'Consulta de rotina',
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: baseNow.toISOString(),
    atualizado_em: baseNow.toISOString(),
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AgendamentosService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('bloqueia agendamento fora das regras (menos de 2h) antes de chamar a API', () => {
    let errorMsg = '';
    const tooSoonStart = new Date(2026, 10, 30, 9, 0, 0);
    const tooSoonEnd = new Date(2026, 10, 30, 9, 30, 0);

    service
      .agendar(
        {
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: tooSoonStart.toISOString(),
          data_hora_fim: tooSoonEnd.toISOString(),
          observacoes: '',
        },
        baseNow,
      )
      .subscribe({ error: (err: Error) => (errorMsg = err.message) });

    expect(errorMsg).toContain('2 horas');
    httpMock.expectNone(`${environment.supabaseUrl}/rest/v1/agendamentos`);
  });

  it('cria agendamento válido via POST e atualiza signal ordenado', () => {
    service
      .agendar(
        {
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: slot1030.toISOString(),
          data_hora_fim: slot1100.toISOString(),
          observacoes: 'Consulta de rotina',
        },
        baseNow,
      )
      .subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'POST',
    );
    expect(req.request.body.status).toBe('AGENDADO');
    req.flush([mockAgendamento]);

    expect(service.agendamentos().length).toBe(1);
  });

  it('aplica FALTA_COBRADA e cobrar_taxa_cancelamento=true quando desmarcação tem menos de 2h', () => {
    service.loadAgendamentos().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush([mockAgendamento]);

    const lateCancelNow = new Date(2026, 10, 30, 9, 15, 0); // faltam 1h15
    service.desmarcar(mockAgendamento, 'Imprevisto no trânsito', lateCancelNow).subscribe();

    const patchReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(patchReq.request.body).toEqual({
      status: 'FALTA_COBRADA',
      cobrar_taxa_cancelamento: true,
      motivo_alteracao: 'Imprevisto no trânsito',
    });

    patchReq.flush([
      {
        ...mockAgendamento,
        status: 'FALTA_COBRADA',
        cobrar_taxa_cancelamento: true,
        motivo_alteracao: 'Imprevisto no trânsito',
      },
    ]);

    expect(service.agendamentos()[0]?.status).toBe('FALTA_COBRADA');
  });

  it('confirma chegada gravando classificação de triagem Manchester', () => {
    service.loadAgendamentos().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush([mockAgendamento]);

    service
      .confirmarChegada('ag-1', {
        classificacao_triagem: 'URGENTE',
        notas_triagem: 'PA 14/9, febre 38.2°C',
      })
      .subscribe();

    const patchReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(patchReq.request.body).toEqual({
      status: 'CONFIRMADO',
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'PA 14/9, febre 38.2°C',
    });

    patchReq.flush([
      {
        ...mockAgendamento,
        status: 'CONFIRMADO',
        classificacao_triagem: 'URGENTE',
        notas_triagem: 'PA 14/9, febre 38.2°C',
      },
    ]);

    expect(service.agendamentos()[0]?.classificacao_triagem).toBe('URGENTE');
  });

  it('carrega médicos ativos, trata erro em loadAgendamentos e filtra solicitações e fila do dia', () => {
    vi.useFakeTimers();
    vi.setSystemTime(baseNow);
    TestBed.inject(ClockService).sync();

    try {
      service.loadMedicos().subscribe();
      const medReq = httpMock.expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO' &&
          r.params.get('ativo') === 'eq.true',
      );
      medReq.flush([
        {
          id: 'med-1',
          nome_completo: 'Dr. Henrique',
          especialidade: 'Cardiologia',
          documento: 'CRM-1',
          ativo: true,
        },
      ]);
      expect(service.medicos().length).toBe(1);

      const solicitacao: Agendamento = {
        ...mockAgendamento,
        id: 'ag-sol',
        status: 'REAGENDAMENTO_SOLICITADO',
      };
      const cancelado: Agendamento = {
        ...mockAgendamento,
        id: 'ag-canc',
        status: 'CANCELADO',
      };

      service.loadAgendamentos().subscribe();
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
        .flush([mockAgendamento, solicitacao, cancelado]);

      expect(service.solicitacoesReagendamento()).toEqual([solicitacao]);
      expect(service.filaDoDia().map((a) => a.id)).toEqual(['ag-1', 'ag-sol']);

      service.loadAgendamentos().subscribe({ error: () => undefined });
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
        .flush({}, { status: 500, statusText: 'Server Error' });
      expect(service.error()).toBe('Não foi possível carregar a agenda médica.');
      expect(service.isLoading()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejeita agendamento com campos vazios ou horário em conflito para o mesmo médico', () => {
    let emptyErr = '';
    service
      .agendar(
        {
          paciente_id: ' ',
          medico_id: 'med-1',
          data_hora_inicio: slot1030.toISOString(),
          data_hora_fim: slot1100.toISOString(),
          observacoes: '',
        },
        baseNow,
      )
      .subscribe({ error: (err: Error) => (emptyErr = err.message) });
    expect(emptyErr).toContain('Selecione o paciente e o médico');

    service.loadAgendamentos().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush([mockAgendamento]);

    let conflictErr = '';
    service
      .agendar(
        {
          paciente_id: 'pac-2',
          medico_id: 'med-1',
          data_hora_inicio: slot1030.toISOString(),
          data_hora_fim: slot1100.toISOString(),
          observacoes: '',
        },
        baseNow,
      )
      .subscribe({ error: (err: Error) => (conflictErr = err.message) });
    expect(conflictErr).toContain('já está ocupado');
  });

  it('reagenda validando regras e conflito, registra triagem, desmarca sem taxa e solicita reagendamento', () => {
    const slot1400 = new Date(2026, 10, 30, 14, 0, 0);
    const slot1430 = new Date(2026, 10, 30, 14, 30, 0);
    const outroAg: Agendamento = {
      ...mockAgendamento,
      id: 'ag-2',
      data_hora_inicio: slot1400.toISOString(),
      data_hora_fim: slot1430.toISOString(),
    };

    service.loadAgendamentos().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush([mockAgendamento, outroAg]);

    // Conflito com ag-2 ao tentar reagendar ag-1 para 14:00
    let conflictErr = '';
    service
      .reagendar(
        'ag-1',
        {
          medico_id: 'med-1',
          data_hora_inicio: slot1400.toISOString(),
          data_hora_fim: slot1430.toISOString(),
          motivo_alteracao: 'Troca',
        },
        baseNow,
      )
      .subscribe({ error: (err: Error) => (conflictErr = err.message) });
    expect(conflictErr).toContain('já está ocupado');

    // Reagendamento válido para 15:00
    const slot1500 = new Date(2026, 10, 30, 15, 0, 0);
    const slot1530 = new Date(2026, 10, 30, 15, 30, 0);
    service
      .reagendar(
        'ag-1',
        {
          medico_id: 'med-1',
          data_hora_inicio: slot1500.toISOString(),
          data_hora_fim: slot1530.toISOString(),
          motivo_alteracao: 'Reagendado pela recepção',
        },
        baseNow,
      )
      .subscribe();

    const reagReq = httpMock.expectOne(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` &&
        r.method === 'PATCH' &&
        r.params.get('id') === 'eq.ag-1',
    );
    expect(reagReq.request.body.status).toBe('AGENDADO');
    expect(reagReq.request.body.horario_sugerido_paciente).toBeNull();
    reagReq.flush([
      {
        ...mockAgendamento,
        data_hora_inicio: slot1500.toISOString(),
        data_hora_fim: slot1530.toISOString(),
      },
    ]);

    // Confirmar chegada sem triagem e registrarTriagem isolado
    service.confirmarChegada('ag-1').subscribe();
    const checkinReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(checkinReq.request.body).toEqual({ status: 'CONFIRMADO' });
    checkinReq.flush([{ ...mockAgendamento, status: 'CONFIRMADO' }]);

    service
      .registrarTriagem('ag-1', { classificacao_triagem: 'EMERGENCIA', notas_triagem: '   ' })
      .subscribe();
    const triagemReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(triagemReq.request.body).toEqual({
      classificacao_triagem: 'EMERGENCIA',
      notas_triagem: null,
    });
    triagemReq.flush([{ ...mockAgendamento, classificacao_triagem: 'EMERGENCIA' }]);

    // Desmarcar dentro do prazo (>= 2h -> CANCELADO, sem taxa)
    service.desmarcar(mockAgendamento, 'Viagem', baseNow).subscribe();
    const cancelReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(cancelReq.request.body).toEqual({
      status: 'CANCELADO',
      cobrar_taxa_cancelamento: false,
      motivo_alteracao: 'Viagem',
    });
    cancelReq.flush([{ ...mockAgendamento, status: 'CANCELADO' }]);

    // Bloqueia desmarcação de agendamento já concluído
    let blockErr = '';
    service
      .desmarcar({ ...mockAgendamento, status: 'CONCLUIDO' }, 'Motivo', baseNow)
      .subscribe({ error: (err: Error) => (blockErr = err.message) });
    expect(blockErr).toContain('não pode ser mais desmarcado');

    // Solicitar reagendamento (motivo curto falha, motivo válido dispara PATCH)
    let shortReasonErr = '';
    service
      .solicitarReagendamento('ag-2', { motivo_alteracao: 'oi', horario_sugerido_paciente: null })
      .subscribe({ error: (err: Error) => (shortReasonErr = err.message) });
    expect(shortReasonErr).toContain('mínimo 5 caracteres');

    service
      .solicitarReagendamento('ag-2', {
        motivo_alteracao: 'Compromisso familiar',
        horario_sugerido_paciente: slot1500.toISOString(),
      })
      .subscribe();
    const solReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'PATCH',
    );
    expect(solReq.request.body).toEqual({
      status: 'REAGENDAMENTO_SOLICITADO',
      motivo_alteracao: 'Compromisso familiar',
      horario_sugerido_paciente: slot1500.toISOString(),
    });
    solReq.flush([{ ...outroAg, status: 'REAGENDAMENTO_SOLICITADO' }]);
  });
});
