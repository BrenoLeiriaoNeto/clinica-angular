import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { Receituario } from '../models/receituario.model';
import { ReceituariosService } from '../services/receituarios.service';

describe('ReceituariosService', () => {
  let service: ReceituariosService;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1/receituarios`;
  const rpcUrl = `${environment.supabaseUrl}/rest/v1/rpc`;

  const mockReceituario: Receituario = {
    id: 'rec-1',
    consulta_id: 'cons-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    emitido_em: '2026-12-03T14:00:00Z',
    validade_ate: '2027-01-02T14:00:00Z',
    status: 'ATIVO',
    motivo_solicitacao_paciente: null,
    justificativa_medico: null,
    liberado_retroativamente_em: null,
    observacoes_gerais: 'Manter hidratação adequada.',
    itens: [
      {
        id: 'item-1',
        receituario_id: 'rec-1',
        medicamento_id: 'med-cat-1',
        medicamento_nome: 'Amoxicilina 500mg',
        dosagem: '1 cápsula',
        frequencia: 'A cada 8 horas',
        duracao_dias: 7,
        instrucoes: 'Tomar após as refeições.',
      },
    ],
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(ReceituariosService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega receituário por consulta_id e popula o estado', () => {
    let loaded: Receituario | null = null;
    service.loadByConsultaId('cons-1').subscribe((r) => (loaded = r));

    httpMock
      .expectOne(
        (r) =>
          r.url === restUrl && r.method === 'GET' && r.params.get('consulta_id') === 'eq.cons-1',
      )
      .flush([mockReceituario]);

    expect(loaded).toEqual(mockReceituario);
    expect(service.currentReceituario()?.itens?.length).toBe(1);
  });

  it('rejeita salvamento com lista vazia sem disparar HTTP', () => {
    let errorMsg = '';
    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 30,
        observacoes_gerais: null,
        itens: [],
      })
      .subscribe({ error: (err: Error) => (errorMsg = err.message) });

    expect(errorMsg).toContain('Adicione ao menos um medicamento');
  });

  it('salva receituário híbrido via RPC e recarrega a projeção completa', () => {
    let saved: Receituario | undefined;

    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 30,
        observacoes_gerais: '  Manter hidratação adequada. ',
        itens: [
          {
            medicamento_id: 'med-cat-1',
            medicamento_nome: 'Amoxicilina 500mg',
            dosagem: '1 cápsula',
            frequencia: 'A cada 8 horas',
            duracao_dias: 7,
            instrucoes: '  Tomar após as refeições. ',
          },
          {
            medicamento_id: null,
            medicamento_nome: 'Vitamina D 2000UI',
            dosagem: '1 cápsula',
            frequencia: '1x ao dia',
            duracao_dias: 60,
            instrucoes: null,
          },
        ],
      })
      .subscribe((r) => (saved = r));

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/salvar_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body.p_validade_dias).toBe(30);
    expect(rpcReq.request.body.p_observacoes_gerais).toBe('Manter hidratação adequada.');
    expect(rpcReq.request.body.p_itens.length).toBe(2);
    expect(rpcReq.request.body.p_itens[1].medicamento_id).toBeNull();
    rpcReq.flush(mockReceituario);

    httpMock
      .expectOne(
        (r) =>
          r.url === restUrl && r.method === 'GET' && r.params.get('consulta_id') === 'eq.cons-1',
      )
      .flush([mockReceituario]);

    expect(saved).toEqual(mockReceituario);
    expect(service.currentReceituario()).toEqual(mockReceituario);
  });

  it('remove receituário via RPC e limpa o estado atual', () => {
    service.removerReceituario('cons-1').subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/remover_receituario` && r.method === 'POST',
    );
    expect(req.request.body).toEqual({ p_consulta_id: 'cons-1' });
    req.flush(null);

    expect(service.currentReceituario()).toBeNull();
  });
});
