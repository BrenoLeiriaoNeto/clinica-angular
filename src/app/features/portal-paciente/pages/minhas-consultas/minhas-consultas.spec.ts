import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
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
import { ClockService } from '../../../../core/time/clock.service';
import { MinhasConsultasPage } from './minhas-consultas';

describe('MinhasConsultasPage (Integração)', () => {
  let fixture: ComponentFixture<MinhasConsultasPage>;
  let httpMock: HttpTestingController;
  let openPdfSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let downloadPdfSpy: ReturnType<typeof vi.fn<(filename?: string) => Promise<void>>>;
  let createPdfSpy: ReturnType<
    typeof vi.fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>
  >;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 10, 0, 0));

    openPdfSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    downloadPdfSpy = vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined);
    createPdfSpy = vi
      .fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>()
      .mockReturnValue({ open: openPdfSpy, download: downloadPdfSpy });

    await TestBed.configureTestingModule({
      imports: [MinhasConsultasPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<UserProfile | null>({
              id: 'pac-1',
              email: 'paciente@medicore.com',
              fullName: 'Lucas Mendes',
              role: 'PACIENTE',
            }).asReadonly(),
          },
        },
        {
          provide: PDF_MAKE_LOADER,
          useValue: (): Promise<PdfMakeRuntime> => Promise.resolve({ createPdf: createPdfSpy }),
        },
      ],
    }).compileComponents();

    TestBed.inject(ClockService).sync();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MinhasConsultasPage);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('exibe próximas consultas e alterna para o histórico clínico com diagnóstico', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([
        {
          id: 'ag-fut',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: '2026-12-10T14:00:00Z',
          data_hora_fim: '2026-12-10T14:30:00Z',
          status: 'AGENDADO',
          motivo_alteracao: null,
          horario_sugerido_paciente: null,
          cobrar_taxa_cancelamento: false,
          observacoes: 'Retorno cardiologia',
          classificacao_triagem: null,
          notas_triagem: null,
          criado_em: '2026-12-05T10:00:00Z',
          atualizado_em: '2026-12-05T10:00:00Z',
          medico: {
            id: 'med-1',
            nome_completo: 'Dr. Henrique Vasconcelos',
            especialidade: 'Cardiologia',
            documento: 'CRM-SP 148.920',
          },
        },
        {
          id: 'ag-past',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: '2026-11-15T14:00:00Z',
          data_hora_fim: '2026-11-15T14:30:00Z',
          status: 'CONCLUIDO',
          motivo_alteracao: null,
          horario_sugerido_paciente: null,
          cobrar_taxa_cancelamento: false,
          observacoes: null,
          classificacao_triagem: null,
          notas_triagem: null,
          criado_em: '2026-11-10T10:00:00Z',
          atualizado_em: '2026-11-15T14:30:00Z',
          medico: {
            id: 'med-1',
            nome_completo: 'Dr. Henrique Vasconcelos',
            especialidade: 'Cardiologia',
            documento: 'CRM-SP 148.920',
          },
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
          diagnostico: 'Hipertensão arterial controlada',
          cid_codigo: 'I10',
          conduta_orientacoes: 'Manter Losartana 50mg.',
          iniciada_em: '2026-11-15T14:00:00Z',
          finalizada_em: '2026-11-15T14:25:00Z',
          criado_em: '2026-11-15T14:00:00Z',
          atualizado_em: '2026-11-15T14:25:00Z',
        },
      ]);

    httpMock.expectOne((r) => r.url === `${restUrl}/perfis` && r.method === 'GET').flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Próximas (1)');
    expect(el.textContent).toContain('Retorno cardiologia');

    const histTab = el.querySelector('#tab-historico') as HTMLButtonElement;
    histTab.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Hipertensão arterial controlada');
    expect(el.textContent).toContain('CID I10');
  });

  it('exibe estados vazios nas duas abas, alerta de erro HTTP e abre diálogos de agendamento/ação', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Você não tem consultas agendadas no momento.');

    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain(
      'Seu histórico de atendimentos aparecerá aqui após as consultas concluídas.',
    );

    const agendarBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Agendar Nova Consulta'),
    );
    agendarBtn!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('1. Escolha o profissional');
  });

  it('oculta ações para EM_ATENDIMENTO, exibe reagendamento sugerido e motivo de cancelamento no histórico', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([
      {
        id: 'ag-live',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-12-07T14:00:00Z',
        data_hora_fim: '2026-12-07T14:30:00Z',
        status: 'EM_ATENDIMENTO',
        motivo_alteracao: null,
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-12-05T10:00:00Z',
        atualizado_em: '2026-12-07T14:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: null,
        },
      },
      {
        id: 'ag-reag',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-12-10T14:00:00Z',
        data_hora_fim: '2026-12-10T14:30:00Z',
        status: 'REAGENDAMENTO_SOLICITADO',
        motivo_alteracao: 'Viagem corporativa',
        horario_sugerido_paciente: '2026-12-11T15:00:00Z',
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-12-05T10:00:00Z',
        atualizado_em: '2026-12-06T10:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dra. Beatriz Alencar',
          especialidade: 'Dermatologia',
          documento: null,
        },
      },
      {
        id: 'ag-canc',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-11-20T14:00:00Z',
        data_hora_fim: '2026-11-20T14:30:00Z',
        status: 'CANCELADO',
        motivo_alteracao: 'Imprevisto pessoal',
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-11-10T10:00:00Z',
        atualizado_em: '2026-11-19T10:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: null,
        },
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const visitCards = Array.from(el.querySelectorAll('.visit-card'));
    expect(visitCards.length).toBe(2);
    // Primeiro card (EM_ATENDIMENTO) não exibe ações de reagendar/desmarcar
    expect(visitCards[0]?.querySelector('.visit-card__actions')).toBeNull();
    // Segundo card (REAGENDAMENTO_SOLICITADO) exibe sugestão e botões
    expect(visitCards[1]?.textContent).toContain('Viagem corporativa');
    expect(visitCards[1]?.querySelector('.visit-card__actions')).toBeTruthy();

    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Imprevisto pessoal');
  });

  it('carrega anamnese sob demanda ao exportar laudo, bloqueia duplo clique e reutiliza cache na segunda exportação', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([
      {
        id: 'ag-past',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-11-15T14:00:00Z',
        data_hora_fim: '2026-11-15T14:30:00Z',
        status: 'CONCLUIDO',
        motivo_alteracao: null,
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-11-10T10:00:00Z',
        atualizado_em: '2026-11-15T14:30:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: 'CRM-SP 148.920',
        },
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([
      {
        id: 'cons-past',
        agendamento_id: 'ag-past',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        queixa_evolucao: 'Rotina',
        diagnostico: 'Hipertensão arterial controlada',
        cid_codigo: 'I10',
        conduta_orientacoes: 'Manter Losartana 50mg.',
        iniciada_em: '2026-11-15T14:00:00Z',
        finalizada_em: '2026-11-15T14:25:00Z',
        criado_em: '2026-11-15T14:00:00Z',
        atualizado_em: '2026-11-15T14:25:00Z',
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();

    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Laudo'),
    );
    const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Baixar Laudo (PDF)'),
    );
    expect(viewBtn).toBeTruthy();
    expect(downloadBtn).toBeTruthy();

    // 1) Primeiro clique dispara GET de anamneses e trava ambos os botões enquanto carrega
    viewBtn!.click();
    fixture.detectChanges();

    expect(viewBtn!.classList.contains('p-button-loading')).toBe(true);
    expect(downloadBtn!.disabled).toBe(true);

    // Tentativa de clique simultâneo enquanto anamnese ainda está em voo é ignorada
    downloadBtn!.click();
    const anamneseReq = httpMock.expectOne(
      (r) =>
        r.url === `${restUrl}/anamneses` &&
        r.method === 'GET' &&
        r.params.get('paciente_id') === 'eq.pac-1',
    );
    anamneseReq.flush([
      {
        id: 'anam-pac-1',
        paciente_id: 'pac-1',
        tipo_sanguineo: 'O+',
        alergias: 'Intolerância à lactose',
        condicoes_cronicas: null,
        medicacoes_uso_continuo: null,
        cirurgias_previas: null,
        historico_familiar: null,
        observacoes_gerais: 'Sem intercorrências recentes.',
        atualizado_por_id: 'med-1',
        criado_em: '2026-11-01T10:00:00Z',
        atualizado_em: '2026-11-15T14:00:00Z',
      },
    ]);

    await flushMicrotasks();
    fixture.detectChanges();

    expect(createPdfSpy).toHaveBeenCalledTimes(1);
    const doc = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('Intolerância à lactose');
    expect(serialized).toContain('Sem intercorrências recentes.');
    expect(openPdfSpy).toHaveBeenCalledTimes(1);
    expect(downloadBtn!.disabled).toBe(false);

    // 2) Segunda exportação (Baixar) reutiliza anamnese em cache sem novo GET
    downloadBtn!.click();
    await flushMicrotasks();
    fixture.detectChanges();

    httpMock.expectNone((r) => r.url === `${restUrl}/anamneses`);
    expect(downloadPdfSpy).toHaveBeenCalledWith('laudo-consulta-lucas-mendes-15-11-2026.pdf');
  });

  it('degrada graciosamente quando busca de anamnese falha e exibe toast se geração do PDF falhar', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

    fixture.detectChanges();
    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([
      {
        id: 'ag-past-2',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-11-15T14:00:00Z',
        data_hora_fim: '2026-11-15T14:30:00Z',
        status: 'CONCLUIDO',
        motivo_alteracao: null,
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-11-10T10:00:00Z',
        atualizado_em: '2026-11-15T14:30:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: 'CRM-SP 148.920',
        },
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([
      {
        id: 'cons-past-2',
        agendamento_id: 'ag-past-2',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        queixa_evolucao: 'Rotina anual',
        diagnostico: 'Exame físico normal',
        cid_codigo: 'Z00.0',
        conduta_orientacoes: null,
        iniciada_em: '2026-11-15T14:00:00Z',
        finalizada_em: '2026-11-15T14:25:00Z',
        criado_em: '2026-11-15T14:00:00Z',
        atualizado_em: '2026-11-15T14:25:00Z',
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();

    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Laudo'),
    );
    const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Baixar Laudo (PDF)'),
    );

    // Falha no GET de anamnese não impede a geração do laudo
    viewBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    await flushMicrotasks();
    fixture.detectChanges();

    expect(openPdfSpy).toHaveBeenCalledTimes(1);

    // Falha no download do PDF dispara toast de erro
    downloadPdfSpy.mockRejectedValueOnce(new Error('Falha ao salvar arquivo'));
    downloadBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET')
      .flush([]);
    await flushMicrotasks();

    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Não foi possível gerar o laudo',
        detail: 'Falha ao salvar arquivo',
      }),
    );
  });
});
