import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { Agendamento } from '../models/agendamento.model';
import { AgendamentosService } from './agendamentos.service';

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
});
