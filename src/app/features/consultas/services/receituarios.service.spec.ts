import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import {
  canRequestReceituarioRenewal,
  getEffectiveReceituarioStatus,
  inferValidadeDias,
  isReceituarioValidForUse,
  Receituario,
} from '../models/receituario.model';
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

  it('infere validade em dias para opções válidas e aplica fallback 30 para datas inválidas/fora do padrão', () => {
    expect(inferValidadeDias('2026-12-01T10:00:00Z', '2026-12-11T10:00:00Z')).toBe(10);
    expect(inferValidadeDias('2026-12-01T10:00:00Z', '2026-12-31T10:00:00Z')).toBe(30);
    expect(inferValidadeDias('2026-12-01T10:00:00Z', '2027-01-30T10:00:00Z')).toBe(60);
    expect(inferValidadeDias('2026-12-01T10:00:00Z', '2027-03-01T10:00:00Z')).toBe(90);
    expect(inferValidadeDias('2026-12-01T10:00:00Z', '2026-12-16T10:00:00Z')).toBe(30);
    expect(inferValidadeDias('invalida', '2026-12-31T10:00:00Z')).toBe(30);
    expect(inferValidadeDias('2026-12-31T10:00:00Z', '2026-12-01T10:00:00Z')).toBe(30);
  });

  it('valida IDs e faixa de validade sem disparar HTTP e trata erros HTTP nos métodos do serviço', () => {
    const validationErrors: string[] = [];
    const validItem = {
      medicamento_id: null,
      medicamento_nome: 'Dipirona 500mg',
      dosagem: '1 comprimido',
      frequencia: '6/6h',
      duracao_dias: 5,
      instrucoes: null,
    };

    service.loadByConsultaId(' ').subscribe({ error: (e: Error) => validationErrors.push(e.message) });
    service
      .removerReceituario('')
      .subscribe({ error: (e: Error) => validationErrors.push(e.message) });
    service
      .salvarReceituario({
        consulta_id: ' ',
        validade_dias: 30,
        observacoes_gerais: null,
        itens: [validItem],
      })
      .subscribe({ error: (e: Error) => validationErrors.push(e.message) });
    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 0,
        observacoes_gerais: null,
        itens: [validItem],
      })
      .subscribe({ error: (e: Error) => validationErrors.push(e.message) });
    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 181,
        observacoes_gerais: null,
        itens: [validItem],
      })
      .subscribe({ error: (e: Error) => validationErrors.push(e.message) });
    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 15.5,
        observacoes_gerais: null,
        itens: [validItem],
      })
      .subscribe({ error: (e: Error) => validationErrors.push(e.message) });

    expect(validationErrors.length).toBe(6);

    service.loadByConsultaId('cons-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === restUrl && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível carregar o receituário');

    service
      .salvarReceituario({
        consulta_id: 'cons-1',
        validade_dias: 30,
        observacoes_gerais: null,
        itens: [validItem],
      })
      .subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/salvar_receituario` && r.method === 'POST')
      .flush(mockReceituario);
    httpMock
      .expectOne((r) => r.url === restUrl && r.method === 'GET')
      .flush([]);
    expect(service.error()).toContain('Não foi possível salvar o receituário');
    expect(service.isSubmitting()).toBe(false);

    service.removerReceituario('cons-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/remover_receituario` && r.method === 'POST')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível remover o receituário');
    expect(service.isSubmitting()).toBe(false);

    service.clear();
    expect(service.currentReceituario()).toBeNull();
    expect(service.loadedConsultaId()).toBeNull();
    expect(service.solicitacoesReemissao()).toEqual([]);
    expect(service.error()).toBeNull();
  });

  it('avalia status efetivo, validade para uso e elegibilidade de reemissão no modelo de receituário', () => {
    const now = new Date('2026-12-07T12:00:00Z');

    const ativoValido = { status: 'ATIVO' as const, validade_ate: '2026-12-20T12:00:00Z' };
    const ativoVencido = { status: 'ATIVO' as const, validade_ate: '2026-12-01T12:00:00Z' };
    const reemitidoVencido = { status: 'REEMITIDO' as const, validade_ate: '2026-12-01T12:00:00Z' };
    const pendente = { status: 'REEMISSAO_SOLICITADA' as const, validade_ate: '2026-11-01T12:00:00Z' };
    const recusado = { status: 'RECUSADO' as const, validade_ate: '2026-11-01T12:00:00Z' };

    expect(getEffectiveReceituarioStatus(ativoValido, now)).toBe('ATIVO');
    expect(isReceituarioValidForUse(ativoValido, now)).toBe(true);
    expect(canRequestReceituarioRenewal(ativoValido, now)).toBe(false);

    expect(getEffectiveReceituarioStatus(ativoVencido, now)).toBe('VENCIDO');
    expect(isReceituarioValidForUse(ativoVencido, now)).toBe(false);
    expect(canRequestReceituarioRenewal(ativoVencido, now)).toBe(true);

    expect(getEffectiveReceituarioStatus(reemitidoVencido, now)).toBe('VENCIDO');
    expect(canRequestReceituarioRenewal(reemitidoVencido, now)).toBe(true);

    expect(getEffectiveReceituarioStatus(pendente, now)).toBe('REEMISSAO_SOLICITADA');
    expect(canRequestReceituarioRenewal(pendente, now)).toBe(false);
    expect(isReceituarioValidForUse(recusado, now)).toBe(false);
  });

  it('carrega solicitações de reemissão do médico, responde decisão via RPC e trata erros/validações', () => {
    // Carrega receituário atual primeiro para validar sincronização após responderReemissao
    service.loadByConsultaId('cons-1').subscribe();
    httpMock.expectOne((r) => r.url === restUrl && r.method === 'GET').flush([mockReceituario]);

    service.loadSolicitacoesReemissaoMedico('med-1').subscribe();
    httpMock
      .expectOne(
        (r) =>
          r.url === restUrl &&
          r.method === 'GET' &&
          r.params.get('medico_id') === 'eq.med-1' &&
          r.params.get('status') === 'eq.REEMISSAO_SOLICITADA',
      )
      .flush([{ ...mockReceituario, status: 'REEMISSAO_SOLICITADA' }]);

    expect(service.solicitacoesReemissao().length).toBe(1);

    service.responderReemissao('rec-1', true, 'Autorizado por 60 dias', 60).subscribe();
    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/responder_reemissao_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body).toEqual({
      p_receituario_id: 'rec-1',
      p_aprovar: true,
      p_justificativa: 'Autorizado por 60 dias',
      p_validade_dias: 60,
    });
    rpcReq.flush({ ...mockReceituario, status: 'REEMITIDO', justificativa_medico: 'Autorizado por 60 dias' });

    expect(service.solicitacoesReemissao()).toEqual([]);
    expect(service.currentReceituario()?.status).toBe('REEMITIDO');

    // Validações sem HTTP
    const errs: string[] = [];
    service.loadSolicitacoesReemissaoMedico(' ').subscribe({ error: (e: Error) => errs.push(e.message) });
    service.responderReemissao(' ', true, 'Justificativa válida', 30).subscribe({ error: (e: Error) => errs.push(e.message) });
    service.responderReemissao('rec-1', true, 'abc', 30).subscribe({ error: (e: Error) => errs.push(e.message) });
    service.responderReemissao('rec-1', true, 'Justificativa válida', 0).subscribe({ error: (e: Error) => errs.push(e.message) });
    expect(errs.length).toBe(4);

    // Erros HTTP
    service.loadSolicitacoesReemissaoMedico('med-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === restUrl && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível carregar as solicitações de reemissão.');

    service.responderReemissao('rec-1', false, 'Necessita nova consulta presencial').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/responder_reemissao_receituario` && r.method === 'POST')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível registrar a decisão de reemissão.');
  });
});
