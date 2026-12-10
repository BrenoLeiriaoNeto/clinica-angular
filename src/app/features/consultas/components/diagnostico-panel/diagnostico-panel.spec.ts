import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { environment } from '../../../../../environments/environment';
import {
  PDF_MAKE_LOADER,
  PdfMakeDocumentHandle,
  PdfMakeRuntime,
} from '../../../../core/reports/pdf-report.service';
import { Anamnese } from '../../models/anamnese.model';
import { Consulta } from '../../models/consulta.model';
import { DiagnosticoPanel } from './diagnostico-panel';

describe('DiagnosticoPanel', () => {
  let fixture: ComponentFixture<DiagnosticoPanel>;
  let httpMock: HttpTestingController;
  let openPdfSpy: ReturnType<typeof vi.fn<() => Promise<void>>>;
  let downloadPdfSpy: ReturnType<typeof vi.fn<(filename?: string) => Promise<void>>>;
  let createPdfSpy: ReturnType<
    typeof vi.fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>
  >;

  const consultasUrl = `${environment.supabaseUrl}/rest/v1/consultas`;
  const rpcUrl = `${environment.supabaseUrl}/rest/v1/rpc`;

  const openConsulta: Consulta = {
    id: 'cons-1',
    agendamento_id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    queixa_evolucao: 'Cefaleia frontal',
    diagnostico: null,
    cid_codigo: null,
    conduta_orientacoes: null,
    iniciada_em: '2026-12-02T14:00:00Z',
    finalizada_em: null,
    criado_em: '2026-12-02T14:00:00Z',
    atualizado_em: '2026-12-02T14:00:00Z',
  };

  beforeEach(async () => {
    openPdfSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    downloadPdfSpy = vi.fn<(filename?: string) => Promise<void>>().mockResolvedValue(undefined);
    createPdfSpy = vi
      .fn<(doc: TDocumentDefinitions) => PdfMakeDocumentHandle>()
      .mockReturnValue({ open: openPdfSpy, download: downloadPdfSpy });

    await TestBed.configureTestingModule({
      imports: [DiagnosticoPanel],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        {
          provide: PDF_MAKE_LOADER,
          useValue: (): Promise<PdfMakeRuntime> => Promise.resolve({ createPdf: createPdfSpy }),
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DiagnosticoPanel);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('salva rascunho e finaliza consulta após confirmação', () => {
    const finalizedSpy = vi.fn();
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.componentInstance.consultaFinalized.subscribe(finalizedSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const diagField = el.querySelector('#cons-diagnostico') as HTMLTextAreaElement;
    const cidField = el.querySelector('#cons-cid') as HTMLInputElement;

    diagField.value = 'Enxaqueca sem aura';
    diagField.dispatchEvent(new Event('input'));
    cidField.value = 'g43.0';
    cidField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();

    const patchReq = httpMock.expectOne((r) => r.url === consultasUrl && r.method === 'PATCH');
    expect(patchReq.request.body.cid_codigo).toBe('G43.0');
    patchReq.flush([{ ...openConsulta, diagnostico: 'Enxaqueca sem aura', cid_codigo: 'G43.0' }]);

    const formEl = el.querySelector('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const confirmBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirmar e Finalizar'),
    );
    expect(confirmBtn).toBeTruthy();
    confirmBtn!.click();

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST',
    );
    const finalized: Consulta = {
      ...openConsulta,
      diagnostico: 'Enxaqueca sem aura',
      cid_codigo: 'G43.0',
      finalizada_em: '2026-12-02T14:25:00Z',
    };
    rpcReq.flush(finalized);

    expect(finalizedSpy).toHaveBeenCalledWith(finalized);
  });

  it('renderiza prontuário em modo somente leitura quando finalizada_em está preenchido', () => {
    fixture.componentRef.setInput('consulta', {
      ...openConsulta,
      diagnostico: 'Hipertensão controlada',
      cid_codigo: 'I10',
      finalizada_em: '2026-12-02T14:30:00Z',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Prontuário finalizado');
    expect(el.textContent).toContain('CID-10: I10');
    expect(el.textContent).toContain('Hipertensão controlada');
    expect(el.querySelector('form')).toBeNull();
  });

  it('valida campos obrigatórios na finalização, bloqueia rascunho acima do limite e permite cancelar diálogo', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const formEl = el.querySelector<HTMLFormElement>('form')!;
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    const cidField = el.querySelector<HTMLInputElement>('#cons-cid')!;

    // 1) Tenta finalizar sem diagnóstico
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Revise os campos obrigatórios antes de finalizar a consulta.',
    );
    expect(diagField.getAttribute('aria-invalid')).toBe('true');

    // 2) Tenta salvar rascunho com CID acima de 15 caracteres
    cidField.value = 'CID-MUITO-LONGO-12345';
    cidField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Um ou mais campos excederam o limite de caracteres.',
    );
    expect(cidField.getAttribute('aria-invalid')).toBe('true');

    // 3) Corrige CID e diagnóstico, abre modal e clica em Revisar
    cidField.value = 'G43.0';
    cidField.dispatchEvent(new Event('input'));
    diagField.value = 'Enxaqueca sem aura confirmada';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const reviewBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Revisar'),
    );
    expect(reviewBtn).toBeTruthy();
    reviewBtn!.click();
    fixture.detectChanges();

    // Nenhuma requisição HTTP foi disparada
    httpMock.expectNone((r) => r.url === `${rpcUrl}/finalizar_consulta`);
  });

  it('exibe alerta de erro quando falha ao salvar rascunho ou finalizar consulta', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    diagField.value = 'Faringite viral aguda';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();
    httpMock
      .expectOne((r) => r.url === consultasUrl && r.method === 'PATCH')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeTruthy();

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const confirmBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Confirmar e Finalizar'),
    );
    confirmBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
  });

  it('exporta laudo em PDF (visualizar e baixar) com anamnese e exibe toast de erro quando falha', async () => {
    const flushMicrotasks = async (): Promise<void> => {
      for (let i = 0; i < 6; i++) await Promise.resolve();
    };

    const messageService = TestBed.inject(MessageService);
    const toastSpy = vi.spyOn(messageService, 'add');

    const anamnese: Anamnese = {
      id: 'anam-1',
      paciente_id: 'pac-1',
      tipo_sanguineo: 'O+',
      alergias: 'Dipirona sódica',
      condicoes_cronicas: null,
      medicacoes_uso_continuo: null,
      cirurgias_previas: null,
      historico_familiar: null,
      observacoes_gerais: 'Boa evolução clínica.',
      atualizado_por_id: 'med-1',
      criado_em: '2026-12-01T10:00:00Z',
      atualizado_em: '2026-12-01T10:00:00Z',
    };

    fixture.componentRef.setInput('consulta', {
      ...openConsulta,
      diagnostico: 'Hipertensão controlada',
      cid_codigo: 'I10',
      finalizada_em: '2026-12-02T14:30:00Z',
    });
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.componentRef.setInput('pacienteDocumento', '***.482.910-**');
    fixture.componentRef.setInput('anamnese', anamnese);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const viewBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Visualizar Laudo'),
    );
    const downloadBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Baixar Laudo (PDF)'),
    );
    expect(viewBtn).toBeTruthy();
    expect(downloadBtn).toBeTruthy();

    viewBtn!.click();
    await flushMicrotasks();

    expect(createPdfSpy).toHaveBeenCalledTimes(1);
    const generatedDoc = createPdfSpy.mock.calls[0]?.[0] as TDocumentDefinitions;
    const serialized = JSON.stringify(generatedDoc.content);
    expect(serialized).toContain('Lucas Mendes');
    expect(serialized).toContain('Dipirona sódica');
    expect(serialized).toContain('Boa evolução clínica.');
    expect(openPdfSpy).toHaveBeenCalledTimes(1);

    downloadBtn!.click();
    await flushMicrotasks();

    expect(downloadPdfSpy).toHaveBeenCalledWith('laudo-consulta-lucas-mendes-02-12-2026.pdf');

    openPdfSpy.mockRejectedValueOnce(new Error('Pop-up bloqueado'));
    viewBtn!.click();
    await flushMicrotasks();

    expect(toastSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'error',
        summary: 'Não foi possível gerar o laudo',
        detail: 'Pop-up bloqueado',
      }),
    );
  });
});
