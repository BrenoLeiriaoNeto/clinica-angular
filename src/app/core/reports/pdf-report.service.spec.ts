import { TestBed } from '@angular/core/testing';
import type { TDocumentDefinitions } from 'pdfmake/interfaces';
import { PDF_MAKE_LOADER, PdfMakeRuntime, PdfReportService } from './pdf-report.service';

describe('PdfReportService', () => {
  const sampleDoc: TDocumentDefinitions = { content: ['MediCore Teste'] };

  it('carrega o runtime sob demanda apenas uma vez e executa download com sufixo .pdf', async () => {
    const openSpy = vi.fn();
    const downloadSpy = vi.fn();
    const createPdfSpy = vi.fn().mockReturnValue({ open: openSpy, download: downloadSpy });
    const loaderSpy = vi.fn<() => Promise<PdfMakeRuntime>>().mockResolvedValue({
      createPdf: createPdfSpy,
    });

    TestBed.configureTestingModule({
      providers: [{ provide: PDF_MAKE_LOADER, useValue: loaderSpy }],
    });

    const service = TestBed.inject(PdfReportService);
    expect(service.isGenerating()).toBe(false);

    await service.downloadPdf(sampleDoc, 'receituario-lucas');
    await service.openPdf(sampleDoc);

    expect(loaderSpy).toHaveBeenCalledTimes(1);
    expect(createPdfSpy).toHaveBeenCalledTimes(2);
    expect(downloadSpy).toHaveBeenCalledWith('receituario-lucas.pdf');
    expect(openSpy).toHaveBeenCalledTimes(1);
    expect(service.isGenerating()).toBe(false);
  });

  it('limpa o cache do loader em caso de erro para permitir nova tentativa', async () => {
    const loaderSpy = vi
      .fn<() => Promise<PdfMakeRuntime>>()
      .mockRejectedValueOnce(new Error('Falha de rede no chunk'))
      .mockResolvedValueOnce({
        createPdf: vi.fn().mockReturnValue({ open: vi.fn(), download: vi.fn() }),
      });

    TestBed.configureTestingModule({
      providers: [{ provide: PDF_MAKE_LOADER, useValue: loaderSpy }],
    });

    const service = TestBed.inject(PdfReportService);

    await expect(service.openPdf(sampleDoc)).rejects.toThrow('Falha de rede no chunk');
    expect(service.isGenerating()).toBe(false);

    await service.openPdf(sampleDoc);
    expect(loaderSpy).toHaveBeenCalledTimes(2);
  });

  it('preserva sufixo .pdf quando filename já termina com .pdf', async () => {
    const downloadSpy = vi.fn();
    const loaderSpy = vi.fn<() => Promise<PdfMakeRuntime>>().mockResolvedValue({
      createPdf: vi.fn().mockReturnValue({ open: vi.fn(), download: downloadSpy }),
    });

    TestBed.configureTestingModule({
      providers: [{ provide: PDF_MAKE_LOADER, useValue: loaderSpy }],
    });

    const service = TestBed.inject(PdfReportService);
    await service.downloadPdf(sampleDoc, 'laudo-consulta-lucas.pdf');

    expect(downloadSpy).toHaveBeenCalledWith('laudo-consulta-lucas.pdf');
    expect(service.isGenerating()).toBe(false);
  });

  it('mantém isGenerating true enquanto houver jobs concorrentes e reseta ao falhar', async () => {
    let resolveFirst!: () => void;
    let rejectSecond!: (reason?: unknown) => void;

    const firstPromise = new Promise<void>((resolve) => {
      resolveFirst = resolve;
    });
    const secondPromise = new Promise<void>((_resolve, reject) => {
      rejectSecond = reject;
    });

    const openSpy = vi.fn().mockReturnValueOnce(firstPromise);
    const downloadSpy = vi.fn().mockReturnValueOnce(secondPromise);
    const loaderSpy = vi.fn<() => Promise<PdfMakeRuntime>>().mockResolvedValue({
      createPdf: vi.fn().mockReturnValue({ open: openSpy, download: downloadSpy }),
    });

    TestBed.configureTestingModule({
      providers: [{ provide: PDF_MAKE_LOADER, useValue: loaderSpy }],
    });

    const service = TestBed.inject(PdfReportService);

    const job1 = service.openPdf(sampleDoc);
    const job2 = service.downloadPdf(sampleDoc, 'relatorio');

    expect(service.isGenerating()).toBe(true);

    resolveFirst();
    await job1;
    // Ainda há o job2 em andamento
    expect(service.isGenerating()).toBe(true);

    rejectSecond(new Error('Erro ao baixar PDF'));
    await expect(job2).rejects.toThrow('Erro ao baixar PDF');
    expect(service.isGenerating()).toBe(false);
  });
});
