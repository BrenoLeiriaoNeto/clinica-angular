import type { Content, TDocumentDefinitions } from 'pdfmake/interfaces';
import {
  buildDualEntityCard,
  buildHospitalHeader,
  buildSectionBanner,
  buildSignatureAndVerificationBlock,
  createBasePdfDefinition,
  formatFilenameDate,
  formatPdfDateTime,
  InfoCardField,
  MEDICORE_PDF_COLORS,
  sanitizeFilenameSegment,
} from '../../../core/reports/pdf-theme';
import { Anamnese } from '../models/anamnese.model';
import { Consulta } from '../models/consulta.model';

export interface DiagnosticoPdfInput {
  consulta: Consulta;
  pacienteNome: string;
  pacienteDocumento?: string | null;
  medicoNome?: string | null;
  medicoCrm?: string | null;
  medicoEspecialidade?: string | null;
  dataAtendimento?: string | null;
  anamnese?: Anamnese | null;
  geradoEm: Date;
}

export function buildDiagnosticoFilename(
  pacienteNome: string,
  dataRef: string,
  fallbackDate?: Date,
): string {
  const slug = sanitizeFilenameSegment(pacienteNome);
  const datePart = formatFilenameDate(dataRef, fallbackDate);
  return `laudo-consulta-${slug}-${datePart}.pdf`;
}

function buildLabeledParagraph(label: string, text: string): Content {
  return {
    margin: [0, 0, 0, 6],
    stack: [
      { text: `${label}:`, style: 'fieldLabel', margin: [0, 0, 0, 1.5] },
      { text, style: 'bodyText' },
    ],
  };
}

export function buildDiagnosticoPdf(input: DiagnosticoPdfInput): TDocumentDefinitions {
  const { consulta, geradoEm, anamnese } = input;

  if (!consulta.finalizada_em) {
    throw new Error('Somente consultas finalizadas podem gerar relatório de diagnóstico.');
  }

  const medicoNome = input.medicoNome ?? consulta.medico?.nome_completo ?? 'Médico responsável';
  const medicoCrm = input.medicoCrm ?? consulta.medico?.documento ?? null;
  const medicoEsp = input.medicoEspecialidade ?? consulta.medico?.especialidade ?? 'Clínica Médica';
  const shortCode = `DX-${consulta.id.slice(0, 8).toUpperCase()}`;
  const dataConsulta = input.dataAtendimento ?? consulta.iniciada_em;

  const pacienteFields: InfoCardField[] = [
    { label: 'Nome do Paciente', value: input.pacienteNome },
    { label: 'CPF / Documento', value: input.pacienteDocumento || 'Não informado' },
    { label: 'Registro Clínico', value: `#${consulta.id.slice(0, 8).toUpperCase()}` },
  ];

  const medicoFields: InfoCardField[] = [
    { label: 'Nome do Médico', value: medicoNome },
    { label: 'CRM', value: medicoCrm || 'Não informado' },
    { label: 'Especialidade', value: medicoEsp },
  ];

  const anamneseBlocks: Content[] = [];
  if (consulta.queixa_evolucao) {
    anamneseBlocks.push(
      buildLabeledParagraph('Queixa Principal e Evolução', consulta.queixa_evolucao),
    );
  }

  if (anamnese) {
    const resumoVitais: string[] = [];
    if (anamnese.tipo_sanguineo?.trim()) {
      resumoVitais.push(`Tipo Sanguíneo: ${anamnese.tipo_sanguineo.trim()}`);
    }
    if (anamnese.alergias?.trim()) {
      resumoVitais.push(`Alergias: ${anamnese.alergias.trim()}`);
    }
    if (resumoVitais.length > 0) {
      anamneseBlocks.push(
        buildLabeledParagraph('Alertas e Dados Clínicos Base', resumoVitais.join(' • ')),
      );
    }
    if (anamnese.condicoes_cronicas?.trim()) {
      anamneseBlocks.push(
        buildLabeledParagraph(
          'Condições Crônicas e Histórico Médico',
          anamnese.condicoes_cronicas.trim(),
        ),
      );
    }
    if (anamnese.medicacoes_uso_continuo?.trim()) {
      anamneseBlocks.push(
        buildLabeledParagraph(
          'Medicações de Uso Contínuo',
          anamnese.medicacoes_uso_continuo.trim(),
        ),
      );
    }
    if (anamnese.cirurgias_previas?.trim()) {
      anamneseBlocks.push(
        buildLabeledParagraph('Cirurgias Prévias', anamnese.cirurgias_previas.trim()),
      );
    }
    if (anamnese.historico_familiar?.trim()) {
      anamneseBlocks.push(
        buildLabeledParagraph('Histórico Familiar', anamnese.historico_familiar.trim()),
      );
    }
    if (anamnese.observacoes_gerais?.trim()) {
      anamneseBlocks.push(
        buildLabeledParagraph('Observações Gerais da Anamnese', anamnese.observacoes_gerais.trim()),
      );
    }
  }

  if (anamneseBlocks.length === 0) {
    anamneseBlocks.push({
      text: 'Sem registros complementares de anamnese vinculados a este atendimento.',
      style: 'bodyText',
      margin: [0, 0, 0, 4],
    });
  }

  const diagnosticoPrincipalTexto = consulta.cid_codigo
    ? `${consulta.diagnostico ?? 'Não informado.'} (CID-10: ${consulta.cid_codigo})`
    : (consulta.diagnostico ?? 'Não informado.');

  const content: Content[] = [
    buildHospitalHeader({
      docTitle: 'RELATÓRIO DE DIAGNÓSTICO DO PACIENTE',
      badgeText: `Documento Médico Oficial • Prontuário Nº ${shortCode}`,
      primaryDateLabel: 'Atendimento',
      primaryDateValue: formatPdfDateTime(dataConsulta),
      secondaryDateLabel: 'Finalizado em',
      secondaryDateValue: formatPdfDateTime(consulta.finalizada_em),
    }),
    buildDualEntityCard('DADOS DO PACIENTE', pacienteFields, 'MÉDICO RESPONSÁVEL', medicoFields),
    buildSectionBanner('1. ANAMNESE E HISTÓRICO CLÍNICO'),
    {
      margin: [4, 0, 4, 4],
      stack: anamneseBlocks,
    },
    buildSectionBanner('2. DESCRIÇÃO DO DIAGNÓSTICO MÉDICO'),
    {
      margin: [0, 0, 0, 6],
      table: {
        widths: ['*'],
        body: [
          [
            {
              fillColor: MEDICORE_PDF_COLORS.subtleBg,
              margin: [10, 7, 10, 7],
              stack: [
                {
                  text: 'Diagnóstico Principal:',
                  style: 'fieldLabel',
                  margin: [0, 0, 0, 2],
                },
                {
                  text: diagnosticoPrincipalTexto,
                  fontSize: 9.5,
                  bold: true,
                  color: MEDICORE_PDF_COLORS.navy,
                },
              ],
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

  if (consulta.conduta_orientacoes) {
    content.push({
      margin: [4, 2, 4, 4],
      stack: [
        buildLabeledParagraph('Conduta e Recomendações Terapêuticas', consulta.conduta_orientacoes),
      ],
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
    `Laudo Clínico - ${input.pacienteNome}`,
    content,
    geradoEm,
    shortCode,
  );
}
