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
});
