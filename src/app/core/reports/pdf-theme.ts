import type {
  Content,
  DynamicContent,
  StyleDictionary,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';

export const MEDICORE_PDF_COLORS = {
  primary: '#0f766e',
  navy: '#0f172a',
  slate: '#334155',
  muted: '#64748b',
  border: '#cbd5e1',
  subtleBg: '#f8fafc',
  warnBg: '#fffbeb',
  warnBorder: '#f59e0b',
  warnText: '#92400e',
  successBg: '#ecfdf5',
  successBorder: '#10b981',
  successText: '#065f46',
} as const;

export const MEDICORE_PDF_STYLES: StyleDictionary = {
  clinicName: {
    fontSize: 15,
    bold: true,
    color: MEDICORE_PDF_COLORS.navy,
  },
  clinicSub: {
    fontSize: 8.5,
    color: MEDICORE_PDF_COLORS.muted,
  },
  docTitle: {
    fontSize: 13,
    bold: true,
    color: MEDICORE_PDF_COLORS.primary,
    alignment: 'right',
  },
  docSub: {
    fontSize: 8.5,
    color: MEDICORE_PDF_COLORS.muted,
    alignment: 'right',
  },
  sectionTitle: {
    fontSize: 10.5,
    bold: true,
    color: MEDICORE_PDF_COLORS.navy,
    margin: [0, 12, 0, 6],
  },
  fieldLabel: {
    fontSize: 8,
    bold: true,
    color: MEDICORE_PDF_COLORS.muted,
  },
  fieldValue: {
    fontSize: 9.5,
    color: MEDICORE_PDF_COLORS.navy,
  },
  bodyText: {
    fontSize: 9.5,
    lineHeight: 1.35,
    color: MEDICORE_PDF_COLORS.slate,
  },
  smallMuted: {
    fontSize: 8,
    color: MEDICORE_PDF_COLORS.muted,
  },
};

export function formatPdfDate(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '—';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(d);
}

export function formatPdfDateTime(isoOrDate: string | Date | null | undefined): string {
  if (!isoOrDate) return '—';
  const d = isoOrDate instanceof Date ? isoOrDate : new Date(isoOrDate);
  if (Number.isNaN(d.getTime())) return '—';

  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);
}

export function sanitizeFilenameSegment(raw: string): string {
  const clean = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return clean || 'documento';
}

export function buildClinicHeader(docTitle: string, docSubtitle: string): Content {
  return {
    stack: [
      {
        columns: [
          {
            width: '*',
            stack: [
              { text: 'MediCore Clínica Médica', style: 'clinicName' },
              {
                text: 'Sistema Integrado de Prontuário e Gestão Clínica • Seg a Sex, 08h às 19h',
                style: 'clinicSub',
                margin: [0, 2, 0, 0],
              },
            ],
          },
          {
            width: 'auto',
            stack: [
              { text: docTitle, style: 'docTitle' },
              { text: docSubtitle, style: 'docSub', margin: [0, 2, 0, 0] },
            ],
          },
        ],
      },
      {
        canvas: [
          {
            type: 'line',
            x1: 0,
            y1: 0,
            x2: 515,
            y2: 0,
            lineWidth: 1.2,
            lineColor: MEDICORE_PDF_COLORS.primary,
          },
        ],
        margin: [0, 8, 0, 12],
      },
    ],
  };
}

export function buildClinicFooter(geradoEm: Date, documentCode: string): DynamicContent {
  const issuedAt = formatPdfDateTime(geradoEm);

  return (currentPage: number, pageCount: number): Content => ({
    margin: [40, 8, 40, 0],
    columns: [
      {
        width: '*',
        text: `MediCore ERP • Documento ${documentCode} • Emitido em ${issuedAt}`,
        style: 'smallMuted',
      },
      {
        width: 'auto',
        text: `Página ${currentPage} de ${pageCount}`,
        style: 'smallMuted',
        alignment: 'right',
      },
    ],
  });
}

export function createBasePdfDefinition(
  title: string,
  content: Content[],
  geradoEm: Date,
  documentCode: string,
): TDocumentDefinitions {
  return {
    info: {
      title,
      author: 'MediCore Clínica Médica',
      creator: 'MediCore ERP',
    },
    pageSize: 'A4',
    pageMargins: [40, 36, 40, 44],
    defaultStyle: {
      fontSize: 9.5,
      color: MEDICORE_PDF_COLORS.navy,
    },
    styles: MEDICORE_PDF_STYLES,
    footer: buildClinicFooter(geradoEm, documentCode),
    content,
  };
}
