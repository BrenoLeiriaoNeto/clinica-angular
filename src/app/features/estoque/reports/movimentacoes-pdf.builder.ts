import type { Content, TableCell, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  buildDualEntityCard,
  buildHospitalHeader,
  buildSectionBanner,
  createBasePdfDefinition,
  formatFilenameDate,
  formatPdfDateTime,
  InfoCardField,
  MEDICORE_PDF_COLORS,
} from '../../../core/reports/pdf-theme';
import { TipoMovimentacao } from '../models/estoque.model';
import { formatPeriodLabel } from '../utils/movimentacoes-filter';

export interface MovimentacaoExtratoRow {
  id: string;
  criadoEm: string;
  tipo: TipoMovimentacao;
  medicamentoNome: string;
  medicamentoSku: string | null;
  unidadeMedida: string | null;
  quantidadeAnterior: number;
  quantidadeMovimentada: number;
  quantidadePosterior: number;
  gerenteNome: string;
  medicoNome: string | null;
  observacao: string | null;
}

export interface MovimentacoesExtratoSummary {
  totalRegistros: number;
  entradasCount: number;
  entradasUnidades: number;
  saidasCount: number;
  saidasUnidades: number;
  ajustesCount: number;
  ajustesUnidades: number;
  saldoLiquido: number;
}

export interface MovimentacoesExtratoPdfInput {
  movimentacoes: readonly MovimentacaoExtratoRow[];
  dataInicio: Date | null;
  dataFim: Date | null;
  tipoFiltroLabel?: string | null;
  termoBusca?: string | null;
  emitidoPorNome: string;
  emitidoPorDocumento?: string | null;
  geradoEm: Date;
}

const REPORT_ACCENTS = {
  dangerText: '#991b1b',
  dangerBg: '#fef2f2',
  dangerBorder: '#fca5a5',
} as const;

export function summarizeMovimentacoes(
  rows: readonly MovimentacaoExtratoRow[],
): MovimentacoesExtratoSummary {
  let entradasCount = 0;
  let entradasUnidades = 0;
  let saidasCount = 0;
  let saidasUnidades = 0;
  let ajustesCount = 0;
  let ajustesUnidades = 0;

  for (const row of rows) {
    if (row.tipo === 'ENTRADA') {
      entradasCount += 1;
      entradasUnidades += row.quantidadeMovimentada;
    } else if (row.tipo === 'SAIDA') {
      saidasCount += 1;
      saidasUnidades += row.quantidadeMovimentada;
    } else {
      ajustesCount += 1;
      ajustesUnidades += row.quantidadePosterior - row.quantidadeAnterior;
    }
  }

  return {
    totalRegistros: rows.length,
    entradasCount,
    entradasUnidades,
    saidasCount,
    saidasUnidades,
    ajustesCount,
    ajustesUnidades,
    saldoLiquido: entradasUnidades - saidasUnidades,
  };
}

export function buildMovimentacoesFilename(
  dataInicio: Date | null,
  dataFim: Date | null,
  geradoEm: Date,
): string {
  if (dataInicio && dataFim) {
    return `extrato-estoque-${formatFilenameDate(dataInicio)}-a-${formatFilenameDate(dataFim)}.pdf`;
  }
  if (dataInicio) {
    return `extrato-estoque-desde-${formatFilenameDate(dataInicio)}.pdf`;
  }
  if (dataFim) {
    return `extrato-estoque-ate-${formatFilenameDate(dataFim)}.pdf`;
  }
  return `extrato-estoque-${formatFilenameDate(geradoEm)}.pdf`;
}

function getTipoMeta(tipo: TipoMovimentacao): { label: string; color: string } {
  switch (tipo) {
    case 'ENTRADA':
      return { label: 'ENTRADA', color: MEDICORE_PDF_COLORS.successText };
    case 'SAIDA':
      return { label: 'SAÍDA', color: REPORT_ACCENTS.dangerText };
    case 'AJUSTE':
      return { label: 'AJUSTE', color: MEDICORE_PDF_COLORS.warnText };
  }
}

function formatDelta(row: MovimentacaoExtratoRow): string {
  if (row.tipo === 'ENTRADA') return `+${row.quantidadeMovimentada}`;
  if (row.tipo === 'SAIDA') return `-${row.quantidadeMovimentada}`;

  const diff = row.quantidadePosterior - row.quantidadeAnterior;
  if (diff > 0) return `+${diff}`;
  if (diff < 0) return `${diff}`;
  return '0';
}

function buildKpiCard(
  title: string,
  value: string,
  subtitle: string,
  fillColor: string,
  valueColor: string,
): TableCell {
  return {
    fillColor,
    margin: [7, 6, 7, 6],
    stack: [
      { text: title, fontSize: 7.2, bold: true, color: MEDICORE_PDF_COLORS.muted },
      { text: value, fontSize: 12, bold: true, color: valueColor, margin: [0, 2, 0, 1] },
      { text: subtitle, fontSize: 7.2, color: MEDICORE_PDF_COLORS.slate },
    ],
  };
}

function buildAuditVerificationBlock(
  documentCode: string,
  emitidoPorNome: string,
  emitidoPorDocumento: string | null,
  periodLabel: string,
): Content {
  return {
    unbreakable: true,
    margin: [0, 14, 0, 0],
    table: {
      widths: [46, '*', 165],
      body: [
        [
          {
            qr: `MEDICORE-ERP|${documentCode}|${periodLabel}`,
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
                text: 'Extrato gerado a partir da trilha imutável (append-only) de estoque.',
                fontSize: 7.8,
                bold: true,
                color: MEDICORE_PDF_COLORS.navy,
              },
              {
                text: `Controle de rastreabilidade interna • Código ${documentCode}`,
                fontSize: 7.2,
                color: MEDICORE_PDF_COLORS.muted,
                margin: [0, 2, 0, 0],
              },
            ],
          },
          {
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            margin: [4, 16, 8, 6],
            alignment: 'center',
            stack: [
              {
                canvas: [
                  {
                    type: 'line',
                    x1: 6,
                    y1: 0,
                    x2: 147,
                    y2: 0,
                    lineWidth: 0.8,
                    lineColor: MEDICORE_PDF_COLORS.slate,
                  },
                ],
              },
              {
                text: emitidoPorNome,
                fontSize: 8.2,
                bold: true,
                color: MEDICORE_PDF_COLORS.navy,
                margin: [0, 4, 0, 0],
              },
              {
                text: emitidoPorDocumento
                  ? `Gerente de Estoque • ${emitidoPorDocumento}`
                  : 'Gerente de Estoque',
                fontSize: 7,
                color: MEDICORE_PDF_COLORS.muted,
              },
            ],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.7,
      vLineWidth: (i: number) => (i === 0 || i === 3 ? 0.7 : 0),
      hLineColor: () => MEDICORE_PDF_COLORS.border,
      vLineColor: () => MEDICORE_PDF_COLORS.border,
    },
  };
}

export function buildMovimentacoesExtratoPdf(
  input: MovimentacoesExtratoPdfInput,
): TDocumentDefinitions {
  const { movimentacoes, dataInicio, dataFim, geradoEm } = input;

  if (movimentacoes.length === 0) {
    throw new Error('Não há movimentações no período selecionado para gerar o extrato.');
  }

  const periodLabel = formatPeriodLabel(dataInicio, dataFim);
  const summary = summarizeMovimentacoes(movimentacoes);
  const dateStamp = formatFilenameDate(geradoEm).replace(/-/g, '');
  const shortCode = `AUD-${dateStamp}-${String(summary.totalRegistros).padStart(3, '0')}`;
  const saldoPrefix = summary.saldoLiquido > 0 ? '+' : '';
  const ajustesPrefix = summary.ajustesUnidades > 0 ? '+' : '';
  const saldoColor =
    summary.saldoLiquido < 0 ? REPORT_ACCENTS.dangerText : MEDICORE_PDF_COLORS.primaryDark;

  const paramsFields: InfoCardField[] = [
    { label: 'Período Analisado', value: periodLabel },
    { label: 'Tipo Filtrado', value: input.tipoFiltroLabel?.trim() || 'Todos os tipos' },
    {
      label: 'Filtro / Registros',
      value: input.termoBusca?.trim()
        ? `"${input.termoBusca.trim()}" • ${summary.totalRegistros} movimentação(ões)`
        : `${summary.totalRegistros} movimentação(ões) listada(s)`,
    },
  ];

  const issuerFields: InfoCardField[] = [
    { label: 'Emitido por', value: input.emitidoPorNome },
    { label: 'Matrícula / Doc.', value: input.emitidoPorDocumento || 'Não informado' },
    { label: 'Perfil Responsável', value: 'Gerente de Estoque' },
  ];

  const tableHeader: TableCell[] = [
    { text: 'DATA / HORA', style: 'fieldLabel', color: MEDICORE_PDF_COLORS.white },
    { text: 'MEDICAMENTO', style: 'fieldLabel', color: MEDICORE_PDF_COLORS.white },
    { text: 'TIPO', style: 'fieldLabel', color: MEDICORE_PDF_COLORS.white, alignment: 'center' },
    {
      text: 'VARIAÇÃO / SALDO',
      style: 'fieldLabel',
      color: MEDICORE_PDF_COLORS.white,
      alignment: 'right',
    },
    { text: 'RESPONSÁVEL / OBSERVAÇÃO', style: 'fieldLabel', color: MEDICORE_PDF_COLORS.white },
  ];

  const tableBody: TableCell[][] = [
    tableHeader,
    ...movimentacoes.map((row, idx): TableCell[] => {
      const fillColor = idx % 2 === 1 ? MEDICORE_PDF_COLORS.subtleBg : MEDICORE_PDF_COLORS.white;
      const tipoMeta = getTipoMeta(row.tipo);
      const medDetails = [row.medicamentoSku, row.unidadeMedida].filter(Boolean).join(' • ');

      const contextLines: Content[] = [
        { text: `Ger.: ${row.gerenteNome}`, fontSize: 7.5, color: MEDICORE_PDF_COLORS.navy },
      ];

      if (row.medicoNome) {
        contextLines.push({
          text: `Solic.: ${row.medicoNome}`,
          fontSize: 7.2,
          color: MEDICORE_PDF_COLORS.slate,
          margin: [0, 1, 0, 0],
        });
      }

      if (row.observacao?.trim()) {
        contextLines.push({
          text: row.observacao.trim(),
          fontSize: 7.2,
          color: MEDICORE_PDF_COLORS.muted,
          margin: [0, 1.5, 0, 0],
        });
      }

      return [
        {
          text: formatPdfDateTime(row.criadoEm),
          fontSize: 7.6,
          color: MEDICORE_PDF_COLORS.slate,
          fillColor,
          margin: [2, 4, 2, 4],
        },
        {
          fillColor,
          margin: [2, 4, 2, 4],
          stack: [
            {
              text: row.medicamentoNome,
              fontSize: 8.2,
              bold: true,
              color: MEDICORE_PDF_COLORS.navy,
            },
            ...(medDetails
              ? [{ text: medDetails, fontSize: 7, color: MEDICORE_PDF_COLORS.muted }]
              : []),
          ],
        },
        {
          text: tipoMeta.label,
          fontSize: 7.4,
          bold: true,
          color: tipoMeta.color,
          alignment: 'center',
          fillColor,
          margin: [2, 5, 2, 4],
        },
        {
          fillColor,
          alignment: 'right',
          margin: [2, 4, 2, 4],
          stack: [
            { text: formatDelta(row), fontSize: 8.5, bold: true, color: tipoMeta.color },
            {
              text: `${row.quantidadeAnterior} → ${row.quantidadePosterior}`,
              fontSize: 7,
              color: MEDICORE_PDF_COLORS.muted,
            },
          ],
        },
        {
          fillColor,
          margin: [2, 4, 2, 4],
          stack: contextLines,
        },
      ];
    }),
  ];

  const content: Content[] = [
    buildHospitalHeader({
      docTitle: 'EXTRATO DE MOVIMENTAÇÕES DE ESTOQUE',
      badgeText: `Auditoria Operacional • Código ${shortCode}`,
      primaryDateLabel: 'Período',
      primaryDateValue: periodLabel,
      secondaryDateLabel: 'Emitido em',
      secondaryDateValue: formatPdfDateTime(geradoEm),
    }),
    buildDualEntityCard(
      'PARÂMETROS DO EXTRATO',
      paramsFields,
      'RESPONSÁVEL PELA EMISSÃO',
      issuerFields,
    ),
    buildSectionBanner('1. RESUMO OPERACIONAL DO PERÍODO'),
    {
      margin: [0, 0, 0, 8],
      table: {
        widths: ['*', '*', '*', '*'],
        body: [
          [
            buildKpiCard(
              'ENTRADAS',
              `+${summary.entradasUnidades}`,
              `${summary.entradasCount} lançamento(s)`,
              MEDICORE_PDF_COLORS.successBg,
              MEDICORE_PDF_COLORS.successText,
            ),
            buildKpiCard(
              'SAÍDAS',
              `-${summary.saidasUnidades}`,
              `${summary.saidasCount} lançamento(s)`,
              REPORT_ACCENTS.dangerBg,
              REPORT_ACCENTS.dangerText,
            ),
            buildKpiCard(
              'AJUSTES DE INVENTÁRIO',
              `${ajustesPrefix}${summary.ajustesUnidades}`,
              `${summary.ajustesCount} lançamento(s)`,
              MEDICORE_PDF_COLORS.warnBg,
              MEDICORE_PDF_COLORS.warnText,
            ),
            buildKpiCard(
              'SALDO LÍQUIDO (E − S)',
              `${saldoPrefix}${summary.saldoLiquido}`,
              `${summary.totalRegistros} registro(s) no extrato`,
              MEDICORE_PDF_COLORS.primaryTint,
              saldoColor,
            ),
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
    buildSectionBanner('2. EXTRATO CRONOLÓGICO DE MOVIMENTAÇÕES'),
    {
      table: {
        headerRows: 1,
        dontBreakRows: true,
        widths: [64, '*', 46, 62, 140],
        body: tableBody,
      },
      layout: {
        fillColor: (rowIndex: number) => (rowIndex === 0 ? MEDICORE_PDF_COLORS.primaryDark : null),
        hLineWidth: (i: number, node) =>
          i === 0 || i === 1 || i === node.table.body.length ? 0.8 : 0.4,
        vLineWidth: () => 0,
        hLineColor: (i: number) =>
          i === 0 || i === 1 ? MEDICORE_PDF_COLORS.primaryDark : MEDICORE_PDF_COLORS.border,
        paddingLeft: () => 4,
        paddingRight: () => 4,
        paddingTop: () => 3,
        paddingBottom: () => 3,
      },
    },
    buildAuditVerificationBlock(
      shortCode,
      input.emitidoPorNome,
      input.emitidoPorDocumento ?? null,
      periodLabel,
    ),
  ];

  return createBasePdfDefinition(
    `Extrato de Estoque - ${periodLabel}`,
    content,
    geradoEm,
    shortCode,
  );
}
