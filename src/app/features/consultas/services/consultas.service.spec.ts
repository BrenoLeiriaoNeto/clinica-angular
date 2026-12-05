import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { Consulta, formatPatientAge } from '../models/consulta.model';
import { ConsultasService } from './consultas.service';

describe('ConsultasService', () => {
  let service: ConsultasService;
  let httpMock: HttpTestingController;

  const consultasUrl = `${environment.supabaseUrl}/rest/v1/consultas`;
  const rpcUrl = `${environment.supabaseUrl}/rest/v1/rpc`;

  const mockConsulta: Consulta = {
    id: 'cons-1',
    agendamento_id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    queixa_evolucao: 'Cefaleia persistente há 3 dias',
    diagnostico: 'Hipertensão arterial descompensada',
    cid_codigo: 'I10',
    conduta_orientacoes: 'Ajustar posologia e aferir PA diariamente',
    iniciada_em: '2026-12-02T14:00:00Z',
    finalizada_em: null,
    criado_em: '2026-12-02T14:00:00Z',
    atualizado_em: '2026-12-02T14:10:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(ConsultasService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('calcula idade formatada sem desvio de fuso horário e trata datas inválidas ou fora de faixa', () => {
    const ref = new Date(2026, 11, 2); // 02/12/2026
    expect(formatPatientAge('1994-05-18', ref)).toBe('32 anos');
    expect(formatPatientAge('1994-12-20', ref)).toBe('31 anos');
    expect(formatPatientAge('2025-10-01', ref)).toBe('1 ano');
    expect(formatPatientAge(null, ref)).toBeNull();
    expect(formatPatientAge(undefined, ref)).toBeNull();
    expect(formatPatientAge('18/05/1994', ref)).toBeNull();
    expect(formatPatientAge('2030-01-01', ref)).toBeNull();
    expect(formatPatientAge('1800-01-01', ref)).toBeNull();
  });

  it('inicia consulta via RPC iniciar_consulta sinalizando isSubmitting e atualizando estado corrente', () => {
    let result: Consulta | undefined;
    service.iniciarConsulta('ag-1').subscribe((c) => (result = c));

    expect(service.isSubmitting()).toBe(true);

    const req = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/iniciar_consulta` && r.method === 'POST',
    );
    expect(req.request.body).toEqual({ p_agendamento_id: 'ag-1' });
    req.flush(mockConsulta);

    expect(service.isSubmitting()).toBe(false);
    expect(result).toEqual(mockConsulta);
    expect(service.currentConsulta()).toEqual(mockConsulta);
    expect(service.loadedAgendamentoId()).toBe('ag-1');
  });

  it('salva rascunho normalizando texto vazio para null e CID em maiúsculas', () => {
    service
      .salvarRascunho('cons-1', {
        queixa_evolucao: '  Dor torácica leve  ',
        diagnostico: '   ',
        cid_codigo: ' i10 ',
        conduta_orientacoes: '',
      })
      .subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === consultasUrl && r.method === 'PATCH' && r.params.get('id') === 'eq.cons-1',
    );
    expect(req.request.body).toEqual({
      queixa_evolucao: 'Dor torácica leve',
      diagnostico: null,
      cid_codigo: 'I10',
      conduta_orientacoes: null,
    });
    req.flush([{ ...mockConsulta, cid_codigo: 'I10' }]);

    expect(service.currentConsulta()?.cid_codigo).toBe('I10');
  });

  it('rejeita finalização com diagnóstico curto sem disparar HTTP', () => {
    let errorMsg = '';
    service
      .finalizarConsulta('cons-1', {
        queixa_evolucao: '',
        diagnostico: 'abc',
        cid_codigo: '',
        conduta_orientacoes: '',
      })
      .subscribe({ error: (err: Error) => (errorMsg = err.message) });

    expect(errorMsg).toContain('mínimo de 5 caracteres');
  });

  it('finaliza consulta via RPC finalizar_consulta e inclui no histórico local', () => {
    const finalized: Consulta = {
      ...mockConsulta,
      finalizada_em: '2026-12-02T14:25:00Z',
    };

    service
      .finalizarConsulta('cons-1', {
        queixa_evolucao: 'Cefaleia persistente',
        diagnostico: 'Hipertensão arterial descompensada',
        cid_codigo: 'i10',
        conduta_orientacoes: 'Retorno em 15 dias',
      })
      .subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST',
    );
    expect(req.request.body).toEqual({
      p_consulta_id: 'cons-1',
      p_queixa_evolucao: 'Cefaleia persistente',
      p_diagnostico: 'Hipertensão arterial descompensada',
      p_cid_codigo: 'I10',
      p_conduta_orientacoes: 'Retorno em 15 dias',
    });
    req.flush(finalized);

    expect(service.currentConsulta()?.finalizada_em).toBe('2026-12-02T14:25:00Z');
    expect(service.historicoPaciente()[0]?.id).toBe('cons-1');
  });

  it('carrega consulta por agendamento, histórico do paciente e limpa estado via clearCurrent()', () => {
    let loaded: Consulta | null | undefined;
    service.loadByAgendamentoId('ag-1').subscribe((res) => (loaded = res));

    httpMock
      .expectOne(
        (r) =>
          r.url === consultasUrl &&
          r.method === 'GET' &&
          r.params.get('agendamento_id') === 'eq.ag-1',
      )
      .flush([mockConsulta]);

    expect(loaded).toEqual(mockConsulta);
    expect(service.loadedAgendamentoId()).toBe('ag-1');

    let emptyLoaded: Consulta | null | undefined;
    service.loadByAgendamentoId('ag-vazio').subscribe((res) => (emptyLoaded = res));
    httpMock
      .expectOne(
        (r) =>
          r.url === consultasUrl &&
          r.method === 'GET' &&
          r.params.get('agendamento_id') === 'eq.ag-vazio',
      )
      .flush([]);
    expect(emptyLoaded).toBeNull();

    const finalized = { ...mockConsulta, id: 'cons-ant', finalizada_em: '2026-11-20T14:25:00Z' };
    service.loadHistoricoPaciente('pac-1').subscribe();
    httpMock
      .expectOne(
        (r) =>
          r.url === consultasUrl &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-1' &&
          r.params.get('finalizada_em') === 'not.is.null',
      )
      .flush([finalized]);

    expect(service.historicoPaciente()).toEqual([finalized]);
    expect(service.loadedHistoricoPacienteId()).toBe('pac-1');

    service.clearCurrent();
    expect(service.currentConsulta()).toBeNull();
    expect(service.loadedAgendamentoId()).toBeNull();
    expect(service.historicoPaciente()).toEqual([]);
    expect(service.loadedHistoricoPacienteId()).toBeNull();
    expect(service.error()).toBeNull();
  });

  it('rejeita identificadores vazios sem HTTP e trata erros HTTP nos fluxos de leitura e escrita', () => {
    const emptyErrors: string[] = [];
    const form = {
      queixa_evolucao: '',
      diagnostico: 'Diagnóstico válido',
      cid_codigo: '',
      conduta_orientacoes: '',
    };

    service.loadByAgendamentoId(' ').subscribe({ error: (e: Error) => emptyErrors.push(e.message) });
    service.loadHistoricoPaciente('').subscribe({ error: (e: Error) => emptyErrors.push(e.message) });
    service.iniciarConsulta(' ').subscribe({ error: (e: Error) => emptyErrors.push(e.message) });
    service.salvarRascunho('', form).subscribe({ error: (e: Error) => emptyErrors.push(e.message) });
    service
      .finalizarConsulta(' ', form)
      .subscribe({ error: (e: Error) => emptyErrors.push(e.message) });

    expect(emptyErrors.length).toBe(5);

    service.loadByAgendamentoId('ag-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === consultasUrl && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível carregar os dados da consulta');

    service.loadHistoricoPaciente('pac-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === consultasUrl && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível carregar o histórico clínico');

    service.iniciarConsulta('ag-1').subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/iniciar_consulta` && r.method === 'POST')
      .flush({}, { status: 400, statusText: 'Bad Request' });
    expect(service.error()).toContain('Não foi possível iniciar o atendimento');
    expect(service.isSubmitting()).toBe(false);

    service.salvarRascunho('cons-1', form).subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === consultasUrl && r.method === 'PATCH')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível salvar o rascunho');
    expect(service.isSubmitting()).toBe(false);

    service.finalizarConsulta('cons-1', form).subscribe({ error: () => undefined });
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST')
      .flush({}, { status: 500, statusText: 'Server Error' });
    expect(service.error()).toContain('Não foi possível finalizar a consulta');
    expect(service.isSubmitting()).toBe(false);
  });
});
