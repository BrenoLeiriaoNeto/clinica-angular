import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  buildDualEntityCard,
  buildHospitalHeader,
  buildSectionBanner,
  buildSignatureAndVerificationBlock,
  createBasePdfDefinition,
  formatFilenameDate,
  formatPdfDate,
  formatPdfDateTime,
  InfoCardField,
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

export function buildReceituarioFilename(
  pacienteNome: string,
  emitidoEm: string,
  fallbackDate?: Date,
): string {
  const slug = sanitizeFilenameSegment(pacienteNome);
  const datePart = formatFilenameDate(emitidoEm, fallbackDate);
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

  const pacienteFields: InfoCardField[] = [
    { label: 'Nome do Paciente', value: input.pacienteNome },
    { label: 'CPF / Documento', value: input.pacienteDocumento || 'Não informado' },
    {
      label: 'Referência Clínica',
      value: input.diagnosticoResumo || 'Prescrição ambulatorial',
    },
  ];

  const medicoFields: InfoCardField[] = [
    { label: 'Profissional Prescritor', value: medicoNome },
    { label: 'CRM', value: medicoCrm || 'Não informado' },
    { label: 'Especialidade', value: medicoEsp },
  ];

  const content: Content[] = [
    buildHospitalHeader({
      docTitle: 'RECEITUÁRIO MÉDICO',
      badgeText: `Prescrição Oficial • Código ${shortCode}`,
      primaryDateLabel: 'Emitido em',
      primaryDateValue: formatPdfDate(receituario.emitido_em),
      secondaryDateLabel: 'Válido até',
      secondaryDateValue: formatPdfDate(receituario.validade_ate),
    }),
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
                  fontSize: 8.3,
                  bold: true,
                  color: MEDICORE_PDF_COLORS.successText,
                },
                ...(receituario.justificativa_medico
                  ? [
                      {
                        text: `Parecer médico: ${receituario.justificativa_medico}`,
                        fontSize: 8.3,
                        color: MEDICORE_PDF_COLORS.slate,
                        margin: [0, 2, 0, 0] as [number, number, number, number],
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
      margin: [0, 0, 0, 8],
    });
  }

  content.push(
    buildDualEntityCard('DADOS DO PACIENTE', pacienteFields, 'MÉDICO PRESCRITOR', medicoFields),
    buildSectionBanner('1. PRESCRIÇÃO MEDICAMENTOSA'),
  );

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
                      fontSize: 10,
                      bold: true,
                      color: MEDICORE_PDF_COLORS.navy,
                    },
                    {
                      width: 'auto',
                      text: item.medicamento_id ? 'Catálogo da Clínica' : 'Farmácia Externa',
                      fontSize: 7.4,
                      bold: true,
                      color: MEDICORE_PDF_COLORS.primary,
                      alignment: 'right',
                    },
                  ],
                },
                {
                  text: `Posologia: ${item.dosagem} • ${item.frequencia} • Duração: ${item.duracao_dias} ${item.duracao_dias === 1 ? 'dia' : 'dias'}`,
                  fontSize: 8.9,
                  bold: true,
                  color: MEDICORE_PDF_COLORS.slate,
                  margin: [0, 3, 0, 0],
                },
                ...(item.instrucoes
                  ? [
                      {
                        text: `Instruções: ${item.instrucoes}`,
                        style: 'bodyText',
                        margin: [0, 2.5, 0, 0] as [number, number, number, number],
                      },
                    ]
                  : []),
              ],
              fillColor: MEDICORE_PDF_COLORS.subtleBg,
              margin: [8, 6, 8, 6],
            },
          ],
        ],
      },
      layout: {
        hLineWidth: () => 0.6,
        vLineWidth: (i: number) => (i === 0 ? 3 : 0.6),
        hLineColor: () => MEDICORE_PDF_COLORS.border,
        vLineColor: (i: number) =>
          i === 0 ? MEDICORE_PDF_COLORS.primary : MEDICORE_PDF_COLORS.border,
      },
      margin: [0, 0, 0, 6],
    }));

    content.push(...itemBlocks);
  }

  if (receituario.observacoes_gerais) {
    content.push(buildSectionBanner('2. ORIENTAÇÕES GERAIS'), {
      text: receituario.observacoes_gerais,
      style: 'bodyText',
      margin: [4, 0, 4, 6],
    });
  }

  content.push(
    buildSignatureAndVerificationBlock({
      documentCode: shortCode,
      medicoNome,
      medicoCrm,
      medicoEspecialidade: medicoEsp,
    }),
  );

  return createBasePdfDefinition(
    `Receituário Médico - ${input.pacienteNome}`,
    content,
    geradoEm,
    shortCode,
  );
}
