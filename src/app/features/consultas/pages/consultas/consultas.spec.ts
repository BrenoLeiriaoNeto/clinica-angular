import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import {
  PDF_MAKE_LOADER,
  PdfMakeDocumentHandle,
  PdfMakeRuntime,
} from '../../../../core/reports/pdf-report.service';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { Consulta } from '../../models/consulta.model';
import { ConsultasPage } from './consultas';

describe('ConsultasPage (Integração)', () => {
  let fixture: ComponentFixture<ConsultasPage>;
  let httpMock: HttpTestingController;
  let openPdfSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let createPdfSpy: ReturnType<
    typeof vi.fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>
  >;

  const flushSolicitacoesReemissao = (payload: unknown[] = []): void => {
    httpMock
      .match(
        (r) =>
          r.url === `${restUrl}/receituarios` &&
          r.method === 'GET' &&
          r.params.get('status') === 'eq.REEMISSAO_SOLICITADA',
      )
      .forEach((req) => req.flush(payload));
  };

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  const mockAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: mockMedico.id,
    data_hora_inicio: '2026-12-02T14:00:00Z',
    data_hora_fim: '2026-12-02T14:30:00Z',
    status: 'CONFIRMADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: 'URGENTE',
    notas_triagem: 'Febre 38.5°C',
    criado_em: '2026-12-02T10:00:00Z',
    atualizado_em: '2026-12-02T10:00:00Z',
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
  };

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockMedico);
    openPdfSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    createPdfSpy = vi
      .fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>()
      .mockReturnValue({
        open: openPdfSpy,
        download: vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined),
      });

    await TestBed.configureTestingModule({
      imports: [ConsultasPage],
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
        {
          provide: PDF_MAKE_LOADER,
          useValue: (): Promise<PdfMakeRuntime> => Promise.resolve({ createPdf: createPdfSpy }),
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConsultasPage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega atendimento selecionado, inicia consulta via RPC e exibe formulário de diagnóstico', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([mockAgendamento]);

    flushSolicitacoesReemissao();

    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET')
      .flush([
        {
          id: 'anam-1',
          paciente_id: 'pac-1',
          tipo_sanguineo: 'O+',
          alergias: 'Dipirona sódica',
          condicoes_cronicas: null,
          medicacoes_uso_continuo: null,
          cirurgias_previas: null,
          historico_familiar: null,
          observacoes_gerais: null,
          atualizado_por_id: mockMedico.id,
          criado_em: '2026-12-01T10:00:00Z',
          atualizado_em: '2026-12-01T10:00:00Z',
        },
      ]);

    const consultaGets = httpMock.match(
      (r) => r.url === `${restUrl}/consultas` && r.method === 'GET',
    );
    expect(consultaGets.length).toBe(2);
    consultaGets.forEach((req) => req.flush([]));

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Dipirona sódica');
    expect(el.textContent).toContain('Iniciar Atendimento');

    const startBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Iniciar Atendimento Agora'),
    );
    startBtn!.click();

    const startedConsulta: Consulta = {
      id: 'cons-1',
      agendamento_id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: mockMedico.id,
      queixa_evolucao: null,
      diagnostico: null,
      cid_codigo: null,
      conduta_orientacoes: null,
      iniciada_em: '2026-12-02T14:05:00Z',
      finalizada_em: null,
      criado_em: '2026-12-02T14:05:00Z',
      atualizado_em: '2026-12-02T14:05:00Z',
    };

    httpMock
      .expectOne((r) => r.url === `${restUrl}/rpc/iniciar_consulta` && r.method === 'POST')
      .flush(startedConsulta);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([{ ...mockAgendamento, status: 'EM_ATENDIMENTO' }]);

    flushSolicitacoesReemissao();

    fixture.detectChanges();

    expect(el.querySelector('#cons-diagnostico')).toBeTruthy();
  });

  it('exibe estado vazio e alerta de erro HTTP quando falha ao carregar agendamentos', () => {
    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET').flush([]);
    flushSolicitacoesReemissao();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain(
      'Nenhum atendimento ativo ou recente encontrado na sua agenda.',
    );

    const refreshBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Atualizar'),
    );
    refreshBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    flushSolicitacoesReemissao();
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar a agenda médica.',
    );
  });

  it('seleciona atendimento via query param agendamentoId, preserva rascunho ao alternar abas e isola histórico por paciente', () => {
    const agPaciente2: Agendamento = {
      ...mockAgendamento,
      id: 'ag-2',
      paciente_id: 'pac-2',
      status: 'EM_ATENDIMENTO',
      paciente: {
        ...mockAgendamento.paciente!,
        id: 'pac-2',
        nome_completo: 'Mariana Costa',
      },
    };
    const agOutroMedico: Agendamento = {
      ...mockAgendamento,
      id: 'ag-outro',
      medico_id: 'outro-med',
      paciente: { ...mockAgendamento.paciente!, nome_completo: 'Paciente Outro' },
    };
    const agCancelado: Agendamento = {
      ...mockAgendamento,
      id: 'ag-canc',
      status: 'CANCELADO',
      paciente: { ...mockAgendamento.paciente!, nome_completo: 'Paciente Cancelado' },
    };

    fixture.componentRef.setInput('agendamentoId', 'ag-2');
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([mockAgendamento, agPaciente2, agOutroMedico, agCancelado]);
    flushSolicitacoesReemissao();
    fixture.detectChanges();

    const consultaAbertaPac2: Consulta = {
      id: 'cons-2',
      agendamento_id: 'ag-2',
      paciente_id: 'pac-2',
      medico_id: mockMedico.id,
      queixa_evolucao: null,
      diagnostico: null,
      cid_codigo: null,
      conduta_orientacoes: null,
      iniciada_em: '2026-12-02T14:00:00Z',
      finalizada_em: null,
      criado_em: '2026-12-02T14:00:00Z',
      atualizado_em: '2026-12-02T14:00:00Z',
    };
    const consultaAnteriorPac2: Consulta = {
      ...consultaAbertaPac2,
      id: 'cons-2-old',
      diagnostico: 'Rinite alérgica sazonal',
      cid_codigo: 'J30.4',
      conduta_orientacoes: 'Lavagem nasal diária',
      finalizada_em: '2026-11-15T10:30:00Z',
    };

    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/anamneses` &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-2',
      )
      .flush([]);

    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/consultas` &&
          r.method === 'GET' &&
          r.params.get('agendamento_id') === 'eq.ag-2',
      )
      .flush([consultaAbertaPac2]);

    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/consultas` &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-2',
      )
      .flush([consultaAnteriorPac2]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Mariana Costa');
    expect(el.textContent).not.toContain('Paciente Outro');
    expect(el.textContent).not.toContain('Paciente Cancelado');
    expect(el.querySelector('#tab-historico')?.textContent).toContain('Histórico (1)');

    // Digita diagnóstico em rascunho sem salvar
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    diagField.value = 'Rascunho em andamento';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Alterna para Anamnese (sem GET duplicado pois pac-2 já está no cache!)
    el.querySelector<HTMLButtonElement>('#tab-anamnese')!.click();
    fixture.detectChanges();
    httpMock.expectNone((r) => r.url === `${restUrl}/anamneses`);
    expect(el.querySelector<HTMLElement>('#panel-diagnostico')?.hidden).toBe(true);
    expect(el.querySelector<HTMLElement>('#panel-anamnese')?.hidden).toBe(false);

    // Alterna para Receituário e carrega medicamentos + receituário
    el.querySelector<HTMLButtonElement>('#tab-receituario')!.click();
    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET').flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);
    fixture.detectChanges();
    expect(el.querySelector<HTMLElement>('#panel-receituario')?.hidden).toBe(false);

    // Alterna para Histórico e confere consulta anterior
    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();
    expect(el.querySelector('#panel-historico')?.textContent).toContain('Rinite alérgica sazonal');
    expect(el.querySelector('#panel-historico')?.textContent).toContain('[J30.4]');

    // Volta para Diagnóstico e confirma que o rascunho digitado foi preservado!
    el.querySelector<HTMLButtonElement>('#tab-diagnostico')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')?.value).toBe(
      'Rascunho em andamento',
    );
  });

  it('orienta o médico quando agendamento ainda está AGENDADO e exibe erro quando iniciar_consulta falha', () => {
    const agSemCheckin: Agendamento = {
      ...mockAgendamento,
      id: 'ag-sem-checkin',
      status: 'AGENDADO',
    };

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([mockAgendamento, agSemCheckin]);
    flushSolicitacoesReemissao();
    fixture.detectChanges();

    // Inicia carregando ag-1 (CONFIRMADO tem prioridade sobre AGENDADO)
    httpMock.expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET').flush([]);
    httpMock
      .match((r) => r.url === `${restUrl}/consultas` && r.method === 'GET')
      .forEach((req) => req.flush([]));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;

    // Simula erro na RPC iniciar_consulta
    const startBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Iniciar Atendimento Agora'),
    );
    startBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/rpc/iniciar_consulta` && r.method === 'POST')
      .flush({}, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeTruthy();

    // Seleciona o agendamento AGENDADO na fila lateral
    const queueButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('.queue-item'));
    queueButtons[1]!.click();
    fixture.detectChanges();

    httpMock
      .match((r) => r.url === `${restUrl}/consultas` && r.method === 'GET')
      .forEach((req) => req.flush([]));
    fixture.detectChanges();

    expect(el.textContent).toContain(
      'Este agendamento ainda não teve o check-in confirmado pela recepção.',
    );
  });

  it('alterna para Solicitações de Reemissão preservando rascunho do consultório e exibe erro de reemissões', () => {
    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([{ ...mockAgendamento, status: 'EM_ATENDIMENTO' }]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([
        {
          id: 'rec-pend-1',
          consulta_id: 'cons-old',
          paciente_id: 'pac-1',
          medico_id: mockMedico.id,
          emitido_em: '2026-10-01T14:00:00Z',
          validade_ate: '2026-10-31T14:00:00Z',
          status: 'REEMISSAO_SOLICITADA',
          motivo_solicitacao_paciente: 'Uso contínuo acabando',
          justificativa_medico: null,
          liberado_retroativamente_em: null,
          paciente: { id: 'pac-1', nome_completo: 'Lucas Mendes', documento: null },
        },
      ]);
    fixture.detectChanges();

    const consultaAberta: Consulta = {
      id: 'cons-live',
      agendamento_id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: mockMedico.id,
      queixa_evolucao: null,
      diagnostico: null,
      cid_codigo: null,
      conduta_orientacoes: null,
      iniciada_em: '2026-12-02T14:00:00Z',
      finalizada_em: null,
      criado_em: '2026-12-02T14:00:00Z',
      atualizado_em: '2026-12-02T14:00:00Z',
    };

    httpMock.expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET').flush([]);
    const consultaGets = httpMock.match(
      (r) => r.url === `${restUrl}/consultas` && r.method === 'GET',
    );
    consultaGets[0]!.flush([consultaAberta]);
    consultaGets[1]!.flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#view-reemissoes')?.textContent).toContain(
      'Solicitações de Reemissão (1)',
    );

    // Digita rascunho de diagnóstico
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    diagField.value = 'Evolução digitada antes de ver reemissões';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    // Troca para view de reemissões e volta para consultório: rascunho preservado via [hidden]
    el.querySelector<HTMLButtonElement>('#view-reemissoes')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLElement>('#section-reemissoes')?.hidden).toBe(false);
    expect(el.querySelector<HTMLElement>('#section-consultorio')?.hidden).toBe(true);
    expect(el.querySelector('#section-reemissoes')?.textContent).toContain('Uso contínuo acabando');

    el.querySelector<HTMLButtonElement>('#view-consultorio')!.click();
    fixture.detectChanges();
    expect(el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')?.value).toBe(
      'Evolução digitada antes de ver reemissões',
    );

    // Recarrega e simula erro HTTP em solicitações de reemissão -> aparece no alerta global
    const refreshBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Atualizar'),
    );
    refreshBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([{ ...mockAgendamento, status: 'EM_ATENDIMENTO' }]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar as solicitações de reemissão.',
    );
  });

  it('não vaza anamnese em cache de outro paciente para o laudo PDF quando o paciente atual falha ao carregar anamnese', async () => {
    const agPac1: Agendamento = {
      ...mockAgendamento,
      id: 'ag-pac-1',
      paciente_id: 'pac-1',
      status: 'CONCLUIDO',
    };
    const agPac2: Agendamento = {
      ...mockAgendamento,
      id: 'ag-pac-2',
      paciente_id: 'pac-2',
      status: 'CONCLUIDO',
      data_hora_inicio: '2026-12-02T15:00:00Z',
      data_hora_fim: '2026-12-02T15:30:00Z',
      paciente: {
        ...mockAgendamento.paciente!,
        id: 'pac-2',
        nome_completo: 'Mariana Costa',
      },
    };

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([agPac1, agPac2]);
    flushSolicitacoesReemissao();
    fixture.detectChanges();

    // Carrega anamnese sensível do Paciente 1 (fica no cache do AnamneseService)
    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/anamneses` &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-1',
      )
      .flush([
        {
          id: 'anam-pac-1',
          paciente_id: 'pac-1',
          tipo_sanguineo: 'A-',
          alergias: 'Alergia severa a penicilina',
          condicoes_cronicas: null,
          medicacoes_uso_continuo: null,
          cirurgias_previas: null,
          historico_familiar: null,
          observacoes_gerais: null,
          atualizado_por_id: mockMedico.id,
          criado_em: '2026-12-01T10:00:00Z',
          atualizado_em: '2026-12-01T10:00:00Z',
        },
      ]);
    httpMock
      .match((r) => r.url === `${restUrl}/consultas` && r.method === 'GET')
      .forEach((req) => req.flush([]));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const queueButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('.queue-item'));
    expect(queueButtons.length).toBe(2);

    // Troca para Paciente 2 (consulta finalizada), mas a anamnese do Paciente 2 falha (500)
    queueButtons[1]!.click();
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/anamneses` &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-2',
      )
      .flush({}, { status: 500, statusText: 'Server Error' });

    const consultaPac2: Consulta = {
      id: 'cons-pac-2',
      agendamento_id: 'ag-pac-2',
      paciente_id: 'pac-2',
      medico_id: mockMedico.id,
      queixa_evolucao: null,
      diagnostico: 'Check-up anual sem alterações',
      cid_codigo: 'Z00.0',
      conduta_orientacoes: 'Retorno em 12 meses.',
      iniciada_em: '2026-12-02T15:00:00Z',
      finalizada_em: '2026-12-02T15:25:00Z',
      criado_em: '2026-12-02T15:00:00Z',
      atualizado_em: '2026-12-02T15:25:00Z',
    };

    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/consultas` &&
          r.method === 'GET' &&
          r.params.get('agendamento_id') === 'eq.ag-pac-2',
      )
      .flush([consultaPac2]);
    httpMock
      .expectOne(
        (r) =>
          r.url === `${restUrl}/consultas` &&
          r.method === 'GET' &&
          r.params.get('paciente_id') === 'eq.pac-2',
      )
      .flush([]);
    fixture.detectChanges();

    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Laudo'),
    );
    expect(viewBtn).toBeTruthy();

    viewBtn!.click();
    await Promise.resolve();
    await Promise.resolve();

    expect(createPdfSpy).toHaveBeenCalledTimes(1);
    const doc = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('Mariana Costa');
    expect(serialized).not.toContain('Alergia severa a penicilina');
    expect(serialized).toContain(
      'Sem registros complementares de anamnese vinculados a este atendimento.',
    );
  });
});
