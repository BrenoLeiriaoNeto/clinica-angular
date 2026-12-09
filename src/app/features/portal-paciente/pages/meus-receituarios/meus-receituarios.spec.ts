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
import { ReceituarioDetalhado } from '../../../consultas/models/receituario.model';
import { MeusReceituariosPage } from './meus-receituarios';

describe('MeusReceituariosPage (Integração)', () => {
  let fixture: ComponentFixture<MeusReceituariosPage>;
  let httpMock: HttpTestingController;
  let openPdfSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let downloadPdfSpy: ReturnType<typeof vi.fn<(filename?: string) => Promise<void>>>;
  let createPdfSpy: ReturnType<
    typeof vi.fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>
  >;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const vencida: ReceituarioDetalhado = {
    id: 'rec-venc',
    consulta_id: 'cons-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    emitido_em: '2026-10-01T14:00:00Z',
    validade_ate: '2026-10-31T14:00:00Z',
    status: 'VENCIDO',
    motivo_solicitacao_paciente: null,
    justificativa_medico: null,
    liberado_retroativamente_em: null,
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
    itens: [
      {
        id: 'i-1',
        receituario_id: 'rec-venc',
        medicamento_id: 'med-3',
        medicamento_nome: 'Losartana Potássica 50mg',
        dosagem: '1 comprimido',
        frequencia: 'A cada 24 horas',
        duracao_dias: 30,
        instrucoes: 'Tomar pela manhã.',
      },
    ],
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 13, 0, 0));

    openPdfSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    downloadPdfSpy = vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined);
    createPdfSpy = vi
      .fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>()
      .mockReturnValue({ open: openPdfSpy, download: downloadPdfSpy });

    await TestBed.configureTestingModule({
      imports: [MeusReceituariosPage],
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
    fixture = TestBed.createComponent(MeusReceituariosPage);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('exibe trava de receita vencida e envia solicitação de reemissão via RPC', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([vencida]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Losartana Potássica 50mg');
    expect(el.textContent).toContain('Receita com validade expirada');

    const renewBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Solicitar Reemissão'),
    );
    expect(renewBtn).toBeTruthy();
    renewBtn!.click();
    fixture.detectChanges();

    const textarea = document.querySelector('#reem-motivo') as HTMLTextAreaElement;
    textarea.value = 'Medicação de uso contínuo acabando antes do retorno';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = textarea.closest('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/solicitar_reemissao_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body).toEqual({
      p_receituario_id: 'rec-venc',
      p_motivo: 'Medicação de uso contínuo acabando antes do retorno',
    });

    const updated: ReceituarioDetalhado = {
      ...vencida,
      status: 'REEMISSAO_SOLICITADA',
      motivo_solicitacao_paciente: 'Medicação de uso contínuo acabando antes do retorno',
    };
    rpcReq.flush(updated);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([updated]);
    fixture.detectChanges();

    expect(el.textContent).toContain('Reemissão em análise pelo médico');
  });

  it('filtra por Todas/Válidas/Vencidas/Em Reemissão, exibe pareceres médico e trata erro HTTP ao atualizar', () => {
    const validaReemitida: ReceituarioDetalhado = {
      ...vencida,
      id: 'rec-reem-ok',
      status: 'REEMITIDO',
      validade_ate: '2027-01-10T14:00:00Z',
      liberado_retroativamente_em: '2026-12-05T10:00:00Z',
      justificativa_medico: 'Autorizada continuidade do tratamento crônico.',
      observacoes_gerais: 'Manter aferição semanal da PA.',
      consulta: {
        id: 'cons-1',
        diagnostico: 'Hipertensão arterial',
        cid_codigo: 'I10',
        finalizada_em: '2026-10-01T14:25:00Z',
      },
    };
    const ativoExpirado: ReceituarioDetalhado = {
      ...vencida,
      id: 'rec-ativo-exp',
      status: 'ATIVO',
      validade_ate: '2026-12-01T14:00:00Z',
    };
    const recusado: ReceituarioDetalhado = {
      ...vencida,
      id: 'rec-recusado',
      status: 'RECUSADO',
      justificativa_medico: 'Agendar nova avaliação presencial.',
    };

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([validaReemitida, ativoExpirado, recusado]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const filterButtons = Array.from(el.querySelectorAll<HTMLButtonElement>('.filter-pills__btn'));
    expect(filterButtons[0]?.textContent).toContain('Todas (3)');
    expect(filterButtons[1]?.textContent).toContain('Válidas (1)');
    expect(filterButtons[2]?.textContent).toContain('Vencidas (1)');
    expect(filterButtons[3]?.textContent).toContain('Em Reemissão (0)');
    expect(el.textContent).toContain('Reemissão aprovada');
    expect(el.textContent).toContain('Manter aferição semanal da PA.');
    expect(el.textContent).toContain('[I10]');
    expect(el.textContent).toContain('Reemissão não autorizada pelo médico');
    expect(el.textContent).toContain('Agendar nova avaliação presencial.');

    // Filtra por Válidas
    filterButtons[1]!.click();
    fixture.detectChanges();
    expect(filterButtons[1]?.getAttribute('aria-pressed')).toBe('true');
    expect(el.querySelectorAll('.rx-card').length).toBe(1);

    // Filtra por Vencidas (pega o ATIVO expirado por data!)
    filterButtons[2]!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('.rx-card').length).toBe(1);

    // Filtra por Em Reemissão -> estado vazio
    filterButtons[3]!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Nenhum receituário encontrado neste filtro.');

    // Clica em Atualizar e simula erro HTTP
    const refreshBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Atualizar'),
    );
    refreshBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar seus receituários.',
    );
  });

  it('exporta PDF apenas para receitas válidas, isola spinner no card clicado e exibe toast de erro', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

    const valida1: ReceituarioDetalhado = {
      ...vencida,
      id: 'rec-val-1',
      emitido_em: '2026-12-05T14:00:00Z',
      validade_ate: '2027-01-10T14:00:00Z',
      status: 'ATIVO',
      consulta: {
        id: 'cons-1',
        diagnostico: 'Hipertensão arterial',
        cid_codigo: 'I10',
        finalizada_em: '2026-12-05T14:25:00Z',
      },
    };
    const valida2: ReceituarioDetalhado = {
      ...valida1,
      id: 'rec-val-2',
      emitido_em: '2026-12-06T14:00:00Z',
      consulta: null,
    };

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([valida1, valida2, vencida]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const cards = Array.from(el.querySelectorAll<HTMLElement>('.rx-card'));
    expect(cards.length).toBe(3);

    // Card vencido não exibe botões de PDF
    expect(cards[2]?.querySelector('.rx-card__actions')).toBeNull();

    // Deferred no OPEN do card 1 para validar isolamento de spinner
    let resolveOpen!: () => void;
    openPdfSpy.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveOpen = resolve;
      }),
    );

    const card1ViewBtn = Array.from(cards[0]!.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Visualizar PDF'),
    );
    expect(card1ViewBtn).toBeTruthy();

    card1ViewBtn!.click();
    await flushMicrotasks();
    fixture.detectChanges();

    // Spinner só no botão clicado do card 1, mas botão do card 2 fica desabilitado
    expect(card1ViewBtn!.classList.contains('p-button-loading')).toBe(true);
    const card2DownloadBtn = Array.from(
      cards[1]!.querySelectorAll<HTMLButtonElement>('button'),
    ).find((b) => b.textContent?.includes('Baixar Receita (PDF)'));
    expect(card2DownloadBtn?.classList.contains('p-button-loading')).toBe(false);
    expect(card2DownloadBtn?.disabled).toBe(true);

    resolveOpen();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(card1ViewBtn!.classList.contains('p-button-loading')).toBe(false);
    const doc1 = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
    expect(JSON.stringify(doc1.content)).toContain('[I10] Hipertensão arterial');

    // Download no card 2
    card2DownloadBtn!.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(downloadPdfSpy).toHaveBeenCalledWith('receituario-lucas-mendes-06-12-2026.pdf');

    // Erro no download dispara toast
    downloadPdfSpy.mockRejectedValueOnce(new Error('Erro no navegador'));
    card2DownloadBtn!.click();
    await flushMicrotasks();

    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Não foi possível gerar o PDF',
        detail: 'Erro no navegador',
      }),
    );
  });
});
