import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  buildClinicHeader,
  createBasePdfDefinition,
  formatPdfDate,
  formatPdfDateTime,
  MEDICORE_PDF_COLORS,
  sanitizeFilenameSegment,
} from '../../../core/reports/pdf-theme';
import { Consulta } from '../models/consulta.model';

export interface DiagnosticoPdfInput {
  consulta: Consulta;
  pacienteNome: string;
  pacienteDocumento?: string | null;
  medicoNome?: string | null;
  medicoCrm?: string | null;
  medicoEspecialidade?: string | null;
  dataAtendimento?: string | null;
  geradoEm: Date;
}

export function buildDiagnosticoFilename(pacienteNome: string, dataRef: string): string {
  const slug = sanitizeFilenameSegment(pacienteNome);
  const datePart = formatPdfDate(dataRef).replace(/\//g, '-');
  return `laudo-consulta-${slug}-${datePart}.pdf`;
}

export function buildDiagnosticoPdf(input: DiagnosticoPdfInput): TDocumentDefinitions {
  const { consulta, geradoEm } = input;

  if (!consulta.finalizada_em) {
    throw new Error('Somente consultas finalizadas podem gerar relatório de diagnóstico.');
  }

  const medicoNome = input.medicoNome ?? consulta.medico?.nome_completo ?? 'Médico responsável';
  const medicoCrm = input.medicoCrm ?? consulta.medico?.documento ?? null;
  const medicoEsp = input.medicoEspecialidade ?? consulta.medico?.especialidade ?? 'Clínica Médica';
  const shortCode = `DX-${consulta.id.slice(0, 8).toUpperCase()}`;
  const dataConsulta = input.dataAtendimento ?? consulta.iniciada_em;

  const content: Content[] = [
    buildClinicHeader(
      'RELATÓRIO DE DIAGNÓSTICO CLÍNICO',
      `Prontuário ${shortCode} • Finalizado em ${formatPdfDate(consulta.finalizada_em)}`,
    ),
    {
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
                { text: 'MÉDICO RESPONSÁVEL', style: 'fieldLabel' },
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
                { text: 'Atendimento iniciado: ', style: 'fieldLabel' },
                { text: formatPdfDateTime(dataConsulta), style: 'fieldValue' },
              ],
              margin: [8, 5, 8, 5],
            },
            {
              text: [
                { text: 'Encerrado em: ', style: 'fieldLabel' },
                { text: formatPdfDateTime(consulta.finalizada_em), style: 'fieldValue' },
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
    },
    { text: 'DIAGNÓSTICO CLÍNICO', style: 'sectionTitle' },
    {
      table: {
        widths: ['*'],
        body: [
          [
            {
              stack: [
                ...(consulta.cid_codigo
                  ? [
                      {
                        text: `CID-10: ${consulta.cid_codigo}`,
                        fontSize: 8.5,
                        bold: true,
                        color: MEDICORE_PDF_COLORS.primary,
                        margin: [0, 0, 0, 4] as [number, number, number, number],
                      },
                    ]
                  : []),
                {
                  text: consulta.diagnostico ?? 'Não informado.',
                  style: 'bodyText',
                  color: MEDICORE_PDF_COLORS.navy,
                },
              ],
              fillColor: MEDICORE_PDF_COLORS.subtleBg,
              margin: [10, 8, 10, 8],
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
    },
  ];

  if (consulta.queixa_evolucao) {
    content.push(
      { text: 'QUEIXA PRINCIPAL E EVOLUÇÃO', style: 'sectionTitle' },
      { text: consulta.queixa_evolucao, style: 'bodyText' },
    );
  }

  if (consulta.conduta_orientacoes) {
    content.push(
      { text: 'CONDUTA E ORIENTAÇÕES MÉDICAS', style: 'sectionTitle' },
      { text: consulta.conduta_orientacoes, style: 'bodyText' },
    );
  }

  content.push({
    margin: [0, 32, 0, 0],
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
    `Laudo Clínico - ${input.pacienteNome}`,
    content,
    geradoEm,
    shortCode,
  );
}
