import { inject, InjectionToken, Service, signal } from '@angular/core';
import { TDocumentDefinitions } from 'pdfmake/interfaces';

export interface PdfMakeDocumentHandle {
  open(): void | Promise<void>;
  download(defaultFileName?: string): void | Promise<void>;
}

export interface PdfMakeRuntime {
  createPdf(docDefinition: TDocumentDefinitions): PdfMakeDocumentHandle;
  addVirtualFileSystem?: (vfs: Record<string, string>) => void;
  vfs?: Record<string, string>;
}

export type PdfMakeLoader = () => Promise<PdfMakeRuntime>;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isStringMap(value: unknown): value is Record<string, string> {
  if (!isRecord(value)) return false;
  const entries = Object.entries(value);

  return (
    entries.length > 0 && entries.some(([k, v]) => k.endsWith('.ttf') && typeof v === 'string')
  );
}

function extractVfs(mod: unknown): Record<string, string> | null {
  if (!isRecord(mod)) return null;
  if (isStringMap(mod)) return mod;
  if (isStringMap(mod['default'])) return mod['default'];
  if (isRecord(mod['pdfMake']) && isStringMap(mod['pdfMake']['vfs'])) return mod['pdfMake']['vfs'];
  if (
    isRecord(mod['default']) &&
    isRecord(mod['default']['pdfMake']) &&
    isStringMap(mod['default']['pdfMake']['vfs'])
  )
    return mod['default']['pdfMake']['vfs'];

  return null;
}

function extractPdfMake(mod: unknown): PdfMakeRuntime | null {
  if (!isRecord(mod)) return null;
  if (typeof mod['createPdf'] === 'function') {
    return mod as unknown as PdfMakeRuntime;
  }
  if (isRecord(mod['default']) && typeof mod['default']['createPdf'] === 'function') {
    return mod['default'] as unknown as PdfMakeRuntime;
  }
  return null;
}

async function defaultLoadPdfMake(): Promise<PdfMakeRuntime> {
  const [pdfMakeMod, vfsFontsMod] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);

  const pdfMake = extractPdfMake(pdfMakeMod);
  if (!pdfMake) {
    throw new Error('Não foi possível inicializar o motor de geração de PDF.');
  }

  const vfs = extractVfs(vfsFontsMod);
  if (vfs) {
    if (typeof pdfMake.addVirtualFileSystem === 'function') {
      pdfMake.addVirtualFileSystem(vfs);
    } else {
      pdfMake.vfs = vfs;
    }
  }

  return pdfMake;
}

export const PDF_MAKE_LOADER = new InjectionToken<PdfMakeLoader>('PDF_MAKE_LOADER', {
  providedIn: 'root',
  factory: () => defaultLoadPdfMake,
});

@Service()
export class PdfReportService {
  private readonly loader = inject(PDF_MAKE_LOADER);

  private runtimePromise: Promise<PdfMakeRuntime> | null = null;
  private readonly _isGenerating = signal(false);
  readonly isGenerating = this._isGenerating.asReadonly();

  async openPdf(docDefinition: TDocumentDefinitions): Promise<void> {
    this._isGenerating.set(true);
    try {
      const pdfMake = await this.getRuntime();
      await pdfMake.createPdf(docDefinition).open();
    } finally {
      this._isGenerating.set(false);
    }
  }

  async downloadPdf(docDefinition: TDocumentDefinitions, filename: string): Promise<void> {
    const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    this._isGenerating.set(true);
    try {
      const pdfMake = await this.getRuntime();
      await pdfMake.createPdf(docDefinition).download(safeName);
    } finally {
      this._isGenerating.set(false);
    }
  }

  private getRuntime(): Promise<PdfMakeRuntime> {
    if (!this.runtimePromise) {
      this.runtimePromise = this.loader().catch((err) => {
        this.runtimePromise = null;
        throw err;
      });
    }
    return this.runtimePromise;
  }
}
