import { computed, inject, InjectionToken, Service, signal } from '@angular/core';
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

function toCleanFontMap(value: unknown): Record<string, string> | null {
  if (!isRecord(value)) return null;

  const clean: Record<string, string> = {};
  let hasTtf = false;

  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === 'string' && entry.length > 0) {
      clean[key] = entry;
      if (key.endsWith('.ttf')) {
        hasTtf = true;
      }
    }
  }

  return hasTtf ? clean : null;
}

function extractVfs(mod: unknown): Record<string, string> | null {
  if (!isRecord(mod)) return null;

  const defaultExport = isRecord(mod['default']) ? mod['default'] : null;
  const defaultPdfMake =
    defaultExport && isRecord(defaultExport['pdfMake']) ? defaultExport['pdfMake'] : null;
  const modPdfMake = isRecord(mod['pdfMake']) ? mod['pdfMake'] : null;
  const globalRoot = globalThis as Record<string, unknown>;
  const globalPdfMake = isRecord(globalRoot['pdfMake']) ? globalRoot['pdfMake'] : null;

  const candidates: unknown[] = [
    defaultExport,
    defaultExport?.['vfs'],
    defaultPdfMake?.['vfs'],
    mod['vfs'],
    modPdfMake?.['vfs'],
    mod,
    globalPdfMake?.['vfs'],
  ];

  for (const candidate of candidates) {
    const fontMap = toCleanFontMap(candidate);
    if (fontMap) return fontMap;
  }

  return null;
}

function extractPdfMake(mod: unknown): PdfMakeRuntime | null {
  if (!isRecord(mod)) return null;

  if (isRecord(mod['default']) && typeof mod['default']['createPdf'] === 'function') {
    return mod['default'] as unknown as PdfMakeRuntime;
  }

  if (typeof mod['createPdf'] === 'function') {
    return mod as unknown as PdfMakeRuntime;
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
  if (!vfs) {
    throw new Error('Não foi possível carregar as fontes embutidas do gerador de PDF.');
  }

  if (typeof pdfMake.addVirtualFileSystem === 'function') {
    pdfMake.addVirtualFileSystem(vfs);
  } else {
    pdfMake.vfs = vfs;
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
  private readonly _activeJobs = signal(0);
  readonly isGenerating = computed(() => this._activeJobs() > 0);

  async openPdf(docDefinition: TDocumentDefinitions): Promise<void> {
    this._activeJobs.update((n) => n + 1);
    try {
      const pdfMake = await this.getRuntime();
      await pdfMake.createPdf(docDefinition).open();
    } finally {
      this._activeJobs.update((n) => Math.max(0, n - 1));
    }
  }

  async downloadPdf(docDefinition: TDocumentDefinitions, filename: string): Promise<void> {
    const safeName = filename.endsWith('.pdf') ? filename : `${filename}.pdf`;
    this._activeJobs.update((n) => n + 1);
    try {
      const pdfMake = await this.getRuntime();
      await pdfMake.createPdf(docDefinition).download(safeName);
    } finally {
      this._activeJobs.update((n) => Math.max(0, n - 1));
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
