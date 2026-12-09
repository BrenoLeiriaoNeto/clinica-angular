import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  buildClinicHeader,
  createBasePdfDefinition,
  formatPdfDate,
  formatPdfDateTime,
  MEDICORE_PDF_COLORS,
  sanitizeFilenameSegment,
} from '../../../core/reports/pdf-theme';
import {
  isReceituarioValidForUse,
  Receituario,
  ReceituarioDetalhado,
} from '../models/receituario.model';

export interface ReceituarioPdfInput {
  receituario: Receituario | ReceituarioDetalhado;
  pacienteNome: string;
  pacienteDocumento?: string | null;
  medicoNome?: string | null;
  medicoCrm?: string | null;
  medicoEspecialidade?: string | null;
  diagnosticoResumo?: string | null;
  geradoEm: Date;
}

export function buildReceituarioFilename(pacienteNome: string, emitidoEm: string): string {
  const slug = sanitizeFilenameSegment(pacienteNome);
  const datePart = formatPdfDate(emitidoEm).replace(/\//g, '-');
  return `receituario-${slug}-${datePart}.pdf`;
}

export function buildReceituarioPdf(input: ReceituarioPdfInput): TDocumentDefinitions {
  const { receituario, geradoEm } = input;

  if (!isReceituarioValidForUse(receituario, geradoEm)) {
    throw new Error(
      'Este receituário está vencido ou pendente de reemissão e não pode ser impresso.',
    );
  }

  const medicoNome = input.medicoNome ?? receituario.medico?.nome_completo ?? 'Médico prescritor';
  const medicoCrm = input.medicoCrm ?? receituario.medico?.documento ?? null;
  const medicoEsp =
    input.medicoEspecialidade ?? receituario.medico?.especialidade ?? 'Clínica Médica';
  const shortCode = `RX-${receituario.id.slice(0, 8).toUpperCase()}`;
  const isReissued = receituario.status === 'REEMITIDO';

  const content: Content[] = [
    buildClinicHeader(
      'RECEITUÁRIO MÉDICO',
      `Código ${shortCode} • Válido até ${formatPdfDate(receituario.validade_ate)}`,
    ),
  ];

  if (isReissued) {
    content.push({
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                {
                  text: `REEMISSÃO RETROATIVA AUTORIZADA EM ${formatPdfDateTime(receituario.liberado_retroativamente_em)}`,
                  fontSize: 8.5,
                  bold: true,
                  color: MEDICORE_PDF_COLORS.successText,
                },
                ...(receituario.justificativa_medico
                  ? [
                      {
                        text: `Parecer médico: ${receituario.justificativa_medico}`,
                        fontSize: 8.5,
                        color: MEDICORE_PDF_COLORS.slate,
                        margin: [0, 3, 0, 0] as [number, number, number, number],
                      },
                    ]
                  : []),
              ],
              fillColor: MEDICORE_PDF_COLORS.successBg,
              margin: [8, 6, 8, 6],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.8,
        vLineWidth: () => 0.8,
        hLineColor: () => MEDICORE_PDF_COLORS.successBorder,
        vLineColor: () => MEDICORE_PDF_COLORS.successBorder,
      },
      margin: [0, 0, 0, 10],
    });
  }

  content.push({
    table: {
      widths: ['*', '*'],
      body: [
        [
          {
            stack: [
              { text: 'PACIENTE', style: 'fieldLabel' },
              { text: input.pacienteNome, style: 'fieldValue', bold: true, margin: [0, 2, 0, 0] },
              ...(input.pacienteDocumento
                ? [{ text: `Documento: ${input.pacienteDocumento}`, style: 'smallMuted' }]
                : []),
            ],
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            margin: [8, 6, 8, 6],
          },
          {
            stack: [
              { text: 'PROFISSIONAL PRESCRITOR', style: 'fieldLabel' },
              { text: medicoNome, style: 'fieldValue', bold: true, margin: [0, 2, 0, 0] },
              {
                text: medicoCrm ? `${medicoEsp} • ${medicoCrm}` : medicoEsp,
                style: 'smallMuted',
              },
            ],
            fillColor: MEDICORE_PDF_COLORS.subtleBg,
            margin: [8, 6, 8, 6],
          },
        ],
        [
          {
            text: [
              { text: 'Emitido em: ', style: 'fieldLabel' },
              { text: formatPdfDateTime(receituario.emitido_em), style: 'fieldValue' },
            ],
            margin: [8, 5, 8, 5],
          },
          {
            text: [
              { text: 'Validade até: ', style: 'fieldLabel' },
              { text: formatPdfDate(receituario.validade_ate), style: 'fieldValue', bold: true },
            ],
            margin: [8, 5, 8, 5],
          },
        ],
      ],
    },
    layout: {
      hLineWidth: () => 0.6,
      vLineWidth: () => 0.6,
      hLineColor: () => MEDICORE_PDF_COLORS.border,
      vLineColor: () => MEDICORE_PDF_COLORS.border,
    },
  });

  if (input.diagnosticoResumo) {
    content.push({
      text: [
        { text: 'Referência clínica: ', bold: true, color: MEDICORE_PDF_COLORS.navy },
        { text: input.diagnosticoResumo, color: MEDICORE_PDF_COLORS.slate },
      ],
      fontSize: 9,
      margin: [0, 8, 0, 0],
    });
  }

  content.push({ text: 'PRESCRIÇÃO MEDICAMENTOSA', style: 'sectionTitle' });

  const itens = receituario.itens ?? [];
  if (itens.length === 0) {
    content.push({
      text: 'Nenhum item medicamentoso listado nesta receita.',
      style: 'bodyText',
    });
  } else {
    const itemBlocks: Content[] = itens.map((item, idx) => ({
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                {
                  columns: [
                    {
                      width: '*',
                      text: `${idx + 1}. ${item.medicamento_nome}`,
                      fontSize: 10.5,
                      bold: true,
                      color: MEDICORE_PDF_COLORS.navy,
                    },
                    {
                      width: 'auto',
                      text: item.medicamento_id ? 'Catálogo da Clínica' : 'Farmácia Externa',
                      fontSize: 7.5,
                      bold: true,
                      color: MEDICORE_PDF_COLORS.primary,
                      alignment: 'right',
                    },
                  ],
                },
                {
                  text: `Posologia: ${item.dosagem} • ${item.frequencia} • Duração: ${item.duracao_dias} ${item.duracao_dias === 1 ? 'dia' : 'dias'}`,
                  fontSize: 9.2,
                  bold: true,
                  color: MEDICORE_PDF_COLORS.slate,
                  margin: [0, 4, 0, 0],
                },
                ...(item.instrucoes
                  ? [
                      {
                        text: `Instruções: ${item.instrucoes}`,
                        style: 'bodyText',
                        margin: [0, 3, 0, 0] as [number, number, number, number],
                      },
                    ]
                  : []),
              ],
              margin: [8, 7, 8, 7],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: (i: number) => (i === 0 ? 2.5 : 0.6),
        hLineColor: () => MEDICORE_PDF_COLORS.border,
        vLineColor: (i: number) =>
          i === 0 ? MEDICORE_PDF_COLORS.primary : MEDICORE_PDF_COLORS.border,
      },
      margin: [0, 0, 0, 7],
    }));

    content.push(...itemBlocks);
  }

  if (receituario.observacoes_gerais) {
    content.push(
      { text: 'ORIENTAÇÕES GERAIS', style: 'sectionTitle' },
      {
        text: receituario.observacoes_gerais,
        style: 'bodyText',
        margin: [0, 0, 0, 8],
      },
    );
  }

  content.push({
    margin: [0, 28, 0, 0],
    alignment: 'center',
    stack: [
      {
        canvas: [
          {
            type: 'line',
            x1: 140,
            y1: 0,
            x2: 375,
            y2: 0,
            lineWidth: 0.8,
            lineColor: MEDICORE_PDF_COLORS.slate,
          },
        ],
      },
      { text: medicoNome, bold: true, fontSize: 9.5, margin: [0, 6, 0, 0] },
      {
        text: medicoCrm ? `${medicoEsp} • ${medicoCrm}` : medicoEsp,
        style: 'smallMuted',
      },
    ],
  });

  return createBasePdfDefinition(
    `Receituário Médico - ${input.pacienteNome}`,
    content,
    geradoEm,
    shortCode,
  );
}
