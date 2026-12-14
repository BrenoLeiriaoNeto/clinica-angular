import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { DatePicker } from '@openng/optimus-ui/datepicker';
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
import { AuditoriaEstoquePage } from './auditoria-estoque';

describe('AuditoriaEstoquePage (Integração)', () => {
  let fixture: ComponentFixture<AuditoriaEstoquePage>;
  let httpMock: HttpTestingController;
  let openPdfSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let downloadPdfSpy: ReturnType<typeof vi.fn<(filename?: string) => Promise<void>>>;
  let createPdfSpy: ReturnType<
    typeof vi.fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>
  >;

  beforeEach(async () => {
    openPdfSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    downloadPdfSpy = vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined);
    createPdfSpy = vi
      .fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>()
      .mockReturnValue({ open: openPdfSpy, download: downloadPdfSpy });

    await TestBed.configureTestingModule({
      imports: [AuditoriaEstoquePage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<UserProfile | null>({
              id: 'ger-1',
              email: 'estoque@medicore.com',
              fullName: 'Roberto Nogueira',
              role: 'GERENTE_ESTOQUE',
              document: 'MAT-2088',
            }).asReadonly(),
          },
        },
        {
          provide: PDF_MAKE_LOADER,
          useValue: (): Promise<PdfMakeRuntime> => Promise.resolve({ createPdf: createPdfSpy }),
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AuditoriaEstoquePage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega a trilha imutável de auditoria e filtra por tipo de movimentação', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes` && r.method === 'GET',
    );
    req.flush([
      {
        id: 'mov-1',
        medicamento_id: 'med-1',
        tipo: 'ENTRADA',
        quantidade_anterior: 20,
        quantidade_movimentada: 50,
        quantidade_posterior: 70,
        gerente_responsavel_id: 'ger-1',
        medico_solicitante_id: null,
        observacao: 'Recebimento NF-900',
        criado_em: '2026-11-22T10:00:00Z',
        medicamento: {
          id: 'med-1',
          codigo_sku: 'MED-001',
          nome: 'Amoxicilina 500mg',
          unidade_medida: 'Caixa c/ 21 caps',
        },
        gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
      },
      {
        id: 'mov-2',
        medicamento_id: 'med-1',
        tipo: 'SAIDA',
        quantidade_anterior: 70,
        quantidade_movimentada: 10,
        quantidade_posterior: 60,
        gerente_responsavel_id: 'ger-1',
        medico_solicitante_id: null,
        observacao: 'Dispensação clínica',
        criado_em: '2026-11-22T14:00:00Z',
        medicamento: {
          id: 'med-1',
          codigo_sku: 'MED-001',
          nome: 'Amoxicilina 500mg',
          unidade_medida: 'Caixa c/ 21 caps',
        },
        gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
      },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.textContent).toContain('+50');
    expect(el.textContent).toContain('-10');

    const tipoSelect = el.querySelector('#auditoria-tipo-filter') as HTMLSelectElement;
    tipoSelect.value = 'SAIDA';
    tipoSelect.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(el.querySelector('tbody')?.textContent).toContain('Dispensação clínica');
  });

  it('filtra por busca textual, formata AJUSTE, recarrega via botão Atualizar e exibe erro HTTP', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
      .flush([
        {
          id: 'mov-3',
          medicamento_id: 'med-1',
          tipo: 'AJUSTE',
          quantidade_anterior: 60,
          quantidade_movimentada: 5,
          quantidade_posterior: 55,
          gerente_responsavel_id: 'ger-1',
          medico_solicitante_id: 'med-user-1',
          observacao: 'Inventário mensal',
          criado_em: '2026-11-23T08:00:00Z',
          medicamento: {
            id: 'med-1',
            codigo_sku: 'MED-001',
            nome: 'Amoxicilina 500mg',
            unidade_medida: 'Caixa',
          },
          gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
          medico: { id: 'med-user-1', nome_completo: 'Dr. Henrique' },
        },
      ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('= 5');
    expect(el.textContent).toContain('Dr. Henrique');

    const searchInput = el.querySelector('#auditoria-search') as HTMLInputElement;
    searchInput.value = 'mensal';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);

    searchInput.value = 'termo-inexistente';
    searchInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('tbody tr').length).toBe(0);

    const refreshBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Atualizar'),
    );
    refreshBtn?.click();

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível carregar o histórico de auditoria.',
    );
  });

  it('filtra KPIs, tabela e extrato PDF pelo período selecionado e aplica termo de busca', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 9, 15, 0, 0));
    TestBed.inject(ClockService).sync();

    try {
      fixture.detectChanges();

      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
        .flush([
          {
            id: 'mov-d1',
            medicamento_id: 'med-1',
            tipo: 'ENTRADA',
            quantidade_anterior: 20,
            quantidade_movimentada: 30,
            quantidade_posterior: 50,
            gerente_responsavel_id: 'ger-1',
            medico_solicitante_id: null,
            observacao: 'NF-001 início do mês',
            criado_em: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
            medicamento: {
              id: 'med-1',
              codigo_sku: 'MED-001',
              nome: 'Amoxicilina 500mg',
              unidade_medida: 'Caixa',
            },
            gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
          },
          {
            id: 'mov-d5',
            medicamento_id: 'med-2',
            tipo: 'SAIDA',
            quantidade_anterior: 50,
            quantidade_movimentada: 12,
            quantidade_posterior: 38,
            gerente_responsavel_id: 'ger-1',
            medico_solicitante_id: 'med-u1',
            observacao: 'Dispensação no recorte',
            criado_em: new Date(2026, 11, 5, 14, 30, 0).toISOString(),
            medicamento: {
              id: 'med-2',
              codigo_sku: 'MED-002',
              nome: 'Dipirona 1g',
              unidade_medida: 'Caixa',
            },
            gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
            medico: { id: 'med-u1', nome_completo: 'Dr. Henrique' },
          },
          {
            id: 'mov-d8',
            medicamento_id: 'med-2',
            tipo: 'AJUSTE',
            quantidade_anterior: 38,
            quantidade_movimentada: 35,
            quantidade_posterior: 35,
            gerente_responsavel_id: 'ger-1',
            medico_solicitante_id: null,
            observacao: 'Inventário fora do recorte',
            criado_em: new Date(2026, 11, 8, 16, 0, 0).toISOString(),
            medicamento: {
              id: 'med-2',
              codigo_sku: 'MED-002',
              nome: 'Dipirona 1g',
              unidade_medida: 'Caixa',
            },
            gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
          },
        ]);
      fixture.detectChanges();

      const pickers = fixture.debugElement
        .queryAll(By.directive(DatePicker))
        .map((de) => de.componentInstance as DatePicker);
      expect(pickers.length).toBe(2);

      // Seleciona intervalo 04/12/2026 a 06/12/2026 -> apenas mov-d5 (SAIDA)
      pickers[0]!.onSelect.emit(new Date(2026, 11, 4));
      pickers[1]!.onSelect.emit(new Date(2026, 11, 6));
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      const kpiValues = Array.from(el.querySelectorAll('.kpi-card__value')).map((n) =>
        n.textContent?.trim(),
      );
      expect(kpiValues).toEqual(['1', '0', '1', '0']);
      expect(el.textContent).toContain('No período selecionado');
      expect(el.textContent).toContain('1 registro(s) exibido(s)');
      expect(el.querySelectorAll('tbody tr').length).toBe(1);
      expect(el.querySelector('tbody')?.textContent).toContain('Dispensação no recorte');

      const searchInput = el.querySelector<HTMLInputElement>('#auditoria-search')!;
      searchInput.value = 'Dipirona';
      searchInput.dispatchEvent(new Event('input'));
      fixture.detectChanges();

      const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Visualizar Extrato'),
      );
      const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Baixar Extrato (PDF)'),
      );
      expect(viewBtn?.disabled).toBe(false);
      expect(downloadBtn?.disabled).toBe(false);

      viewBtn!.click();
      await flushMicrotasks();

      expect(createPdfSpy).toHaveBeenCalledTimes(1);
      const doc = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
      const serialized = JSON.stringify(doc.content);
      expect(serialized).toContain('04/12/2026 a 06/12/2026');
      expect(serialized).toContain('Dipirona 1g');
      expect(serialized).toContain('MAT-2088');
      expect(serialized).not.toContain('NF-001 início do mês');
      expect(serialized).not.toContain('Inventário fora do recorte');
      expect(openPdfSpy).toHaveBeenCalledTimes(1);

      downloadBtn!.click();
      await flushMicrotasks();

      expect(downloadPdfSpy).toHaveBeenCalledWith('extrato-estoque-04-12-2026-a-06-12-2026.pdf');
    } finally {
      vi.useRealTimers();
    }
  });

  it('valida intervalo invertido com alerta acessível, bloqueia exportação e restaura tudo ao limpar período', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
      .flush([
        {
          id: 'mov-1',
          medicamento_id: 'med-1',
          tipo: 'ENTRADA',
          quantidade_anterior: 10,
          quantidade_movimentada: 20,
          quantidade_posterior: 30,
          gerente_responsavel_id: 'ger-1',
          medico_solicitante_id: null,
          observacao: 'Reposição',
          criado_em: new Date(2026, 11, 5, 10, 0, 0).toISOString(),
          medicamento: {
            id: 'med-1',
            codigo_sku: 'MED-001',
            nome: 'Amoxicilina 500mg',
            unidade_medida: 'Caixa',
          },
          gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
        },
      ]);
    fixture.detectChanges();

    const pickers = fixture.debugElement
      .queryAll(By.directive(DatePicker))
      .map((de) => de.componentInstance as DatePicker);

    // Intervalo invertido: De 08/12 Até 02/12
    pickers[0]!.onSelect.emit(new Date(2026, 11, 8));
    pickers[1]!.onSelect.emit(new Date(2026, 11, 2));
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('#auditoria-period-error')?.textContent).toContain(
      'A data inicial não pode ser posterior à data final.',
    );
    expect(el.textContent).toContain(
      'Ajuste o intervalo de datas acima para visualizar as movimentações.',
    );
    expect(el.querySelector('table')).toBeNull();

    const inicioInput = el.querySelector<HTMLInputElement>('#auditoria-data-inicio');
    const fimInput = el.querySelector<HTMLInputElement>('#auditoria-data-fim');
    expect(inicioInput?.getAttribute('aria-invalid')).toBe('true');
    expect(fimInput?.getAttribute('aria-describedby')).toBe('auditoria-period-error');

    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Extrato'),
    );
    const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Baixar Extrato (PDF)'),
    );
    expect(viewBtn?.disabled).toBe(true);
    expect(downloadBtn?.disabled).toBe(true);

    // Limpa período e restaura histórico completo
    const clearBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Limpar período'),
    );
    expect(clearBtn).toBeTruthy();
    clearBtn!.click();
    fixture.detectChanges();

    expect(el.querySelector('#auditoria-period-error')).toBeNull();
    expect(el.querySelectorAll('tbody tr').length).toBe(1);
    expect(viewBtn?.disabled).toBe(false);
    expect(
      Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Limpar período'),
      ),
    ).toBeUndefined();
  });

  it('isola spinner no botão clicado durante exportação e exibe toast de erro em caso de falha', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
      .flush([
        {
          id: 'mov-1',
          medicamento_id: 'med-1',
          tipo: 'ENTRADA',
          quantidade_anterior: 10,
          quantidade_movimentada: 15,
          quantidade_posterior: 25,
          gerente_responsavel_id: 'ger-1',
          medico_solicitante_id: null,
          observacao: null,
          criado_em: '2026-12-05T10:00:00Z',
          medicamento: {
            id: 'med-1',
            codigo_sku: 'MED-001',
            nome: 'Amoxicilina 500mg',
            unidade_medida: 'Caixa',
          },
          gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
        },
      ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Extrato'),
    )!;
    const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Baixar Extrato (PDF)'),
    )!;

    let resolveOpen!: () => void;
    openPdfSpy.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveOpen = resolve;
      }),
    );

    viewBtn.click();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(viewBtn.classList.contains('p-button-loading')).toBe(true);
    expect(downloadBtn.classList.contains('p-button-loading')).toBe(false);
    expect(downloadBtn.disabled).toBe(true);

    resolveOpen();
    await flushMicrotasks();
    fixture.detectChanges();

    expect(viewBtn.classList.contains('p-button-loading')).toBe(false);
    expect(downloadBtn.disabled).toBe(false);

    downloadPdfSpy.mockRejectedValueOnce(new Error('Erro ao gravar arquivo'));
    downloadBtn.click();
    await flushMicrotasks();

    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Não foi possível gerar o extrato',
        detail: 'Erro ao gravar arquivo',
      }),
    );
  });

  it('pagina a tabela sem truncar o extrato PDF (exporta todas as movimentações filtradas)', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    const twelveMovs = Array.from({ length: 12 }, (_, idx) => ({
      id: `mov-p-${idx + 1}`,
      medicamento_id: 'med-1',
      tipo: 'ENTRADA' as const,
      quantidade_anterior: idx * 10,
      quantidade_movimentada: 10,
      quantidade_posterior: (idx + 1) * 10,
      gerente_responsavel_id: 'ger-1',
      medico_solicitante_id: null,
      observacao: `Lote #${idx + 1}`,
      criado_em: `2026-12-05T${String(10 + idx).padStart(2, '0')}:00:00Z`,
      medicamento: {
        id: 'med-1',
        codigo_sku: 'MED-001',
        nome: 'Amoxicilina 500mg',
        unidade_medida: 'Caixa',
      },
      gerente: { id: 'ger-1', nome_completo: 'Roberto Nogueira' },
    }));

    fixture.detectChanges();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/estoque_movimentacoes`)
      .flush(twelveMovs);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelectorAll('tbody tr').length).toBe(10);
    expect(el.textContent).toContain('Mostrando 1–10 de 12 movimentações');

    // Exportar na página 1 deve incluir todas as 12 movimentações (inclusive Lote #12)
    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Extrato'),
    )!;
    viewBtn.click();
    await flushMicrotasks();

    const doc = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('Lote #1');
    expect(serialized).toContain('Lote #12');
    expect(serialized).toContain('12 movimentação(ões) listada(s)');

    // Navega para página 2 -> exibe as 2 restantes
    el.querySelector<HTMLButtonElement>('button[aria-label="Ir para a próxima página"]')!.click();
    fixture.detectChanges();
    expect(el.querySelectorAll('tbody tr').length).toBe(2);
    expect(el.textContent).toContain('Mostrando 11–12 de 12 movimentações');
  });
});
