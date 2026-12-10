import type {
  Content,
  ContextPageSize,
  DynamicBackground,
  DynamicContent,
  StyleDictionary,
  TDocumentDefinitions,
} from 'pdfmake/interfaces';

export const MEDICORE_PDF_COLORS = {
  primary: '#0f766e',
  primaryDark: '#115e59',
  primarySoft: '#e6f4f4',
  primaryTint: '#f1f8f8',
  navy: '#0f172a',
  slate: '#334155',
  muted: '#64748b',
  border: '#cbd5e1',
  subtleBg: '#f8fafc',
  white: '#ffffff',
  warnBg: '#fffbeb',
  warnBorder: '#f59e0b',
  warnText: '#92400e',
  successBg: '#ecfdf5',
  successBorder: '#10b981',
  successText: '#065f46',
} as const;

export const MEDICORE_PDF_STYLES: StyleDictionary = {
  clinicName: {
    fontSize: 12,
    bold: true,
    color: MEDICORE_PDF_COLORS.navy,
  },
  clinicSub: {
    fontSize: 7.5,
    color: MEDICORE_PDF_COLORS.primary,
    bold: true,
  },
  docTitle: {
    fontSize: 10.6,
    bold: true,
    color: MEDICORE_PDF_COLORS.navy,
    alignment: 'center',
  },
  sectionBannerText: {
    fontSize: 9.8,
    bold: true,
    color: MEDICORE_PDF_COLORS.primaryDark,
  },
  fieldLabel: {
    fontSize: 8.2,
    bold: true,
    color: MEDICORE_PDF_COLORS.navy,
  },
  fieldValue: {
    fontSize: 8.8,
    color: MEDICORE_PDF_COLORS.slate,
  },
  bodyText: {
    fontSize: 9,
    lineHeight: 1.35,
    color: MEDICORE_PDF_COLORS.slate,
  },
  smallMuted: {
    fontSize: 7.8,
    color: MEDICORE_PDF_COLORS.muted,
  },
};

const MEDICORE_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64">
  <path d="M22 6h20v16h16v20H42v16H22V42H6V22h16V6z" fill="#e6f4f4" stroke="#0f766e" stroke-width="4" stroke-linejoin="round"/>
  <polyline points="11,33 22,33 27,21 33,44 39,27 43,33 53,33" fill="none" stroke="#0f766e" stroke-width="3.6" stroke-linecap="round" stroke-linejoin="round"/>
</svg>`;

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function truncateLabel(value: string, maxLen: number): string {
  const clean = value.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen - 1).trimEnd()}…`;
}

function buildDoctorStampSvg(
  medicoNome: string,
  medicoCrm: string | null,
  medicoEspecialidade: string,
): string {
  const line1 = escapeXml('MEDICORE CLÍNICA MÉDICA');
  const line2 = escapeXml(truncateLabel(medicoNome, 30));
  const line3 = escapeXml(truncateLabel(medicoCrm ?? 'Registro Profissional', 28));
  const line4 = escapeXml(truncateLabel(medicoEspecialidade, 30));

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 210 82" width="210" height="82">
    <g transform="rotate(-5 105 41)">
      <rect x="6" y="6" width="198" height="70" rx="5" fill="#f8fafc" fill-opacity="0.92" stroke="#1e3a8a" stroke-width="1.6"/>
      <rect x="10" y="10" width="190" height="62" rx="3" fill="none" stroke="#1e3a8a" stroke-width="0.6" stroke-dasharray="2,1.5"/>
      <text x="105" y="24" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="8.2" font-weight="bold" fill="#1e3a8a">${line1}</text>
      <text x="105" y="38" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="9.2" font-weight="bold" fill="#1e3a8a">${line2}</text>
      <text x="105" y="51" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="8.4" fill="#1e3a8a">${line3}</text>
      <text x="105" y="63" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="8" fill="#1e3a8a">${line4}</text>
    </g>
  </svg>`;
}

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

  const datePart = formatPdfDate(d);
  const timePart = new Intl.DateTimeFormat('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
  }).format(d);

  return `${datePart} ${timePart}`;
}

export function formatFilenameDate(
  isoOrDate: string | Date | null | undefined,
  fallbackDate?: Date,
): string {
  const formatted = formatPdfDate(isoOrDate);
  if (formatted !== '—') return formatted.replace(/\//g, '-');

  if (fallbackDate) {
    const fallbackFormatted = formatPdfDate(fallbackDate);
    if (fallbackFormatted !== '—') return fallbackFormatted.replace(/\//g, '-');
  }

  return 'sem-data';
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

export interface HospitalHeaderOptions {
  docTitle: string;
  badgeText: string;
  primaryDateLabel: string;
  primaryDateValue: string;
  secondaryDateLabel: string;
  secondaryDateValue: string;
}

export function buildHospitalHeader(options: HospitalHeaderOptions): Content {
  return {
    margin: [0, 0, 0, 10],
    stack: [
      {
        columns: [
          {
            width: 138,
            columns: [
              { svg: MEDICORE_LOGO_SVG, width: 26 },
              {
                width: '*',
                margin: [5, 1, 0, 0],
                stack: [
                  { text: 'MEDICORE', style: 'clinicName' },
                  { text: 'CLÍNICA MÉDICA', style: 'clinicSub' },
                  {
                    text: 'Medicina Integrada & Diagnóstico',
                    fontSize: 6.2,
                    color: MEDICORE_PDF_COLORS.muted,
                    margin: [0, 1, 0, 0],
                  },
                ],
              },
            ],
          },
          {
            width: '*',
            margin: [3, 2, 3, 0],
            stack: [
              { text: options.docTitle, style: 'docTitle' },
              {
                margin: [0, 5, 0, 0],
                table: {
                  widths: ['*'],
                  body: [
                    [
                      {
                        text: options.badgeText,
                        fontSize: 7,
                        bold: true,
                        color: MEDICORE_PDF_COLORS.slate,
                        alignment: 'center',
                        fillColor: MEDICORE_PDF_COLORS.white,
                        margin: [4, 3, 4, 3],
                      },
                    ],
                  ],
                },
                layout: {
                  hLineWidth: () => 0.7,
                  vLineWidth: () => 0.7,
                  hLineColor: () => MEDICORE_PDF_COLORS.border,
                  vLineColor: () => MEDICORE_PDF_COLORS.border,
                },
              },
            ],
          },
          {
            width: 138,
            table: {
              widths: ['*'],
              body: [
                [
                  {
                    fillColor: MEDICORE_PDF_COLORS.primaryTint,
                    margin: [5, 5, 5, 5],
                    stack: [
                      {
                        text: [
                          { text: `${options.primaryDateLabel}: `, bold: true, fontSize: 7.2 },
                          { text: options.primaryDateValue, fontSize: 7.2 },
                        ],
                        color: MEDICORE_PDF_COLORS.navy,
                      },
                      {
                        text: [
                          { text: `${options.secondaryDateLabel}: `, bold: true, fontSize: 7.2 },
                          { text: options.secondaryDateValue, fontSize: 7.2 },
                        ],
                        color: MEDICORE_PDF_COLORS.slate,
                        margin: [0, 2, 0, 0],
                      },
                    ],
                  },
                ],
              ],
            },
            layout: {
              hLineWidth: () => 0.7,
              vLineWidth: () => 0.7,
              hLineColor: () => MEDICORE_PDF_COLORS.border,
              vLineColor: () => MEDICORE_PDF_COLORS.border,
            },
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
            lineWidth: 1.4,
            lineColor: MEDICORE_PDF_COLORS.primary,
          },
        ],
        margin: [0, 8, 0, 0],
      },
    ],
  };
}

export interface InfoCardField {
  label: string;
  value: string;
}

export function buildDualEntityCard(
  leftTitle: string,
  leftFields: readonly InfoCardField[],
  rightTitle: string,
  rightFields: readonly InfoCardField[],
): Content {
  const renderFields = (title: string, fields: readonly InfoCardField[]): Content[] => [
    {
      text: title,
      fontSize: 9.5,
      bold: true,
      color: MEDICORE_PDF_COLORS.navy,
      margin: [0, 0, 0, 4],
    },
    ...fields.map((f): Content => ({
      text: [
        { text: `${f.label}: `, style: 'fieldLabel' },
        { text: f.value, style: 'fieldValue' },
      ],
      margin: [0, 1.5, 0, 0],
    })),
  ];

  return {
    margin: [0, 0, 0, 10],
    table: {
      widths: ['*', '*'],
      body: [
        [
          {
            fillColor: MEDICORE_PDF_COLORS.primaryTint,
            margin: [10, 8, 10, 8],
            stack: renderFields(leftTitle, leftFields),
          },
          {
            fillColor: MEDICORE_PDF_COLORS.primaryTint,
            margin: [10, 8, 10, 8],
            stack: renderFields(rightTitle, rightFields),
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.7,
      vLineWidth: () => 0.7,
      hLineColor: () => MEDICORE_PDF_COLORS.border,
      vLineColor: () => MEDICORE_PDF_COLORS.border,
    },
  };
}

export function buildSectionBanner(title: string): Content {
  return {
    margin: [0, 6, 0, 7],
    table: {
      widths: ['*'],
      body: [
        [
          {
            text: title,
            style: 'sectionBannerText',
            fillColor: MEDICORE_PDF_COLORS.primarySoft,
            margin: [8, 5, 8, 5],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0,
      vLineWidth: (i: number) => (i === 0 ? 3.5 : 0),
      vLineColor: () => MEDICORE_PDF_COLORS.primary,
    },
  };
}

export interface SignatureFooterOptions {
  documentCode: string;
  medicoNome: string;
  medicoCrm: string | null;
  medicoEspecialidade: string;
}

export function buildSignatureAndVerificationBlock(options: SignatureFooterOptions): Content {
  const stampSvg = buildDoctorStampSvg(
    options.medicoNome,
    options.medicoCrm,
    options.medicoEspecialidade,
  );

  return {
    unbreakable: true,
    margin: [0, 14, 0, 0],
    table: {
      widths: [46, '*', 148, 128],
      body: [
        [
          {
            qr: `MEDICORE-ERP|${options.documentCode}|${options.medicoCrm ?? options.medicoNome}`,
            fit: 42,
            foreground: MEDICORE_PDF_COLORS.navy,
            margin: [6, 7, 2, 7],
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
          },
          {
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            margin: [4, 9, 6, 7],
            stack: [
              {
                text: 'Relatório gerado por sistema eletrônico homologado.',
                fontSize: 7.6,
                bold: true,
                color: MEDICORE_PDF_COLORS.navy,
              },
              {
                text: `Autenticidade verificável via QR Code • Código ${options.documentCode}`,
                fontSize: 7.2,
                color: MEDICORE_PDF_COLORS.muted,
                margin: [0, 2, 0, 0],
              },
            ],
          },
          {
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            margin: [4, 18, 4, 6],
            alignment: 'center',
            stack: [
              {
                canvas: [
                  {
                    type: 'line',
                    x1: 6,
                    y1: 0,
                    x2: 134,
                    y2: 0,
                    lineWidth: 0.8,
                    lineColor: MEDICORE_PDF_COLORS.slate,
                  },
                ],
              },
              {
                text: options.medicoNome,
                fontSize: 8.2,
                bold: true,
                color: MEDICORE_PDF_COLORS.navy,
                margin: [0, 4, 0, 0],
              },
              {
                text: options.medicoCrm
                  ? `${options.medicoEspecialidade} • ${options.medicoCrm}`
                  : options.medicoEspecialidade,
                fontSize: 7,
                color: MEDICORE_PDF_COLORS.muted,
              },
            ],
          },
          {
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            svg: stampSvg,
            width: 120,
            margin: [2, 4, 4, 4],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.7,
      vLineWidth: (i: number) => (i === 0 || i === 4 ? 0.7 : 0),
      hLineColor: () => MEDICORE_PDF_COLORS.border,
      vLineColor: () => MEDICORE_PDF_COLORS.border,
    },
  };
}

function buildHospitalBackground(): DynamicBackground {
  return (_currentPage: number, pageSize: ContextPageSize): Content => ({
    canvas: [
      {
        type: 'rect',
        x: 0,
        y: 0,
        w: pageSize.width,
        h: 7,
        color: MEDICORE_PDF_COLORS.primary,
      },
      {
        type: 'rect',
        x: 0,
        y: pageSize.height - 30,
        w: pageSize.width,
        h: 30,
        color: MEDICORE_PDF_COLORS.primaryDark,
      },
    ],
  });
}

function buildHospitalFooter(geradoEm: Date, documentCode: string): DynamicContent {
  const issuedAt = formatPdfDateTime(geradoEm);

  return (currentPage: number, pageCount: number): Content => ({
    margin: [40, 28, 40, 0],
    columnGap: 10,
    columns: [
      {
        width: '*',
        text: `MediCore Clínica Médica • Prontuário Eletrônico • ${documentCode} • Emitido em ${issuedAt}`,
        fontSize: 7.6,
        color: MEDICORE_PDF_COLORS.white,
      },
      {
        width: 68,
        text: `Página ${currentPage} de ${pageCount}`,
        fontSize: 7.6,
        bold: true,
        color: MEDICORE_PDF_COLORS.white,
        alignment: 'right',
        noWrap: true,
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
    pageOrientation: 'portrait',
    pageMargins: [40, 26, 40, 48],
    defaultStyle: {
      fontSize: 9,
      color: MEDICORE_PDF_COLORS.navy,
    },
    styles: MEDICORE_PDF_STYLES,
    background: buildHospitalBackground(),
    footer: buildHospitalFooter(geradoEm, documentCode),
    content,
  };
}
