import { Anamnese } from '../models/anamnese.model';
import { Consulta } from '../models/consulta.model';
import { ReceituarioDetalhado } from '../models/receituario.model';
import { buildDiagnosticoFilename, buildDiagnosticoPdf } from './diagnostico-pdf.builder';
import { buildReceituarioFilename, buildReceituarioPdf } from './receituario-pdf.builder';

describe('Clinical PDF Builders', () => {
  const now = new Date('2026-12-08T15:00:00Z');

  const validReceituario: ReceituarioDetalhado = {
    id: 'eeeeeeee-0001-0001-0001-000000000002',
    consulta_id: 'cons-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    emitido_em: '2026-12-05T14:00:00Z',
    validade_ate: '2027-01-04T14:00:00Z',
    status: 'ATIVO',
    motivo_solicitacao_paciente: null,
    justificativa_medico: null,
    liberado_retroativamente_em: null,
    observacoes_gerais: 'Manter hidratação.',
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
    itens: [
      {
        id: 'i-1',
        receituario_id: 'eeeeeeee-0001-0001-0001-000000000002',
        medicamento_id: 'med-cat-1',
        medicamento_nome: 'Amoxicilina 500mg',
        dosagem: '1 cápsula',
        frequencia: 'A cada 8 horas',
        duracao_dias: 7,
        instrucoes: 'Tomar após refeições.',
      },
      {
        id: 'i-2',
        receituario_id: 'eeeeeeee-0001-0001-0001-000000000002',
        medicamento_id: null,
        medicamento_nome: 'Vitamina D 2000UI',
        dosagem: '1 cápsula',
        frequencia: '1x ao dia',
        duracao_dias: 30,
        instrucoes: null,
      },
    ],
  };

  const finalizedConsulta: Consulta = {
    id: 'dddddddd-0001-0001-0001-000000000002',
    agendamento_id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    queixa_evolucao: 'Dor de garganta há 2 dias',
    diagnostico: 'Faringoamigdalite bacteriana aguda',
    cid_codigo: 'J03.9',
    conduta_orientacoes: 'Antibioticoterapia por 7 dias.',
    iniciada_em: '2026-12-05T14:00:00Z',
    finalizada_em: '2026-12-05T14:25:00Z',
    criado_em: '2026-12-05T14:00:00Z',
    atualizado_em: '2026-12-05T14:25:00Z',
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
  };

  const sampleAnamnese: Anamnese = {
    id: 'anam-1',
    paciente_id: 'pac-1',
    tipo_sanguineo: 'O+',
    alergias: 'Dipirona sódica',
    condicoes_cronicas: 'Hipertensão leve',
    medicacoes_uso_continuo: 'Losartana 50mg',
    cirurgias_previas: null,
    historico_familiar: 'Pai hipertenso',
    observacoes_gerais: null,
    atualizado_por_id: 'med-1',
    criado_em: '2026-11-01T10:00:00Z',
    atualizado_em: '2026-12-01T10:00:00Z',
  };

  it('gera definição hospitalar completa de receituário válido com QR code e carimbo SVG', () => {
    const doc = buildReceituarioPdf({
      receituario: validReceituario,
      pacienteNome: 'Lucas Mendes',
      pacienteDocumento: '***.482.910-**',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(doc.pageOrientation).toBe('portrait');
    expect(serialized).toContain('RECEITUÁRIO MÉDICO');
    expect(serialized).toContain('Prescrição Oficial • Código RX-EEEEEEEE');
    expect(serialized).toContain('Lucas Mendes');
    expect(serialized).toContain('Amoxicilina 500mg');
    expect(serialized).toContain('Catálogo da Clínica');
    expect(serialized).toContain('Vitamina D 2000UI');
    expect(serialized).toContain('Farmácia Externa');
    expect(serialized).toContain('Manter hidratação.');
    expect(serialized).toContain('MEDICORE-ERP|RX-EEEEEEEE');

    expect(buildReceituarioFilename('João André', '2026-12-05T14:00:00Z')).toBe(
      'receituario-joao-andre-05-12-2026.pdf',
    );
  });

  it('inclui selo de reemissão retroativa quando status é REEMITIDO dentro da validade', () => {
    const doc = buildReceituarioPdf({
      receituario: {
        ...validReceituario,
        status: 'REEMITIDO',
        liberado_retroativamente_em: '2026-12-07T10:00:00Z',
        justificativa_medico: 'Continuidade de uso crônico autorizada.',
      },
      pacienteNome: 'Lucas Mendes',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('REEMISSÃO RETROATIVA AUTORIZADA');
    expect(serialized).toContain('Continuidade de uso crônico autorizada.');
  });

  it('bloqueia geração de PDF para receituário vencido ou em reemissão', () => {
    expect(() =>
      buildReceituarioPdf({
        receituario: { ...validReceituario, status: 'VENCIDO' },
        pacienteNome: 'Lucas Mendes',
        geradoEm: now,
      }),
    ).toThrow('vencido ou pendente');

    expect(() =>
      buildReceituarioPdf({
        receituario: {
          ...validReceituario,
          status: 'ATIVO',
          validade_ate: '2026-12-01T00:00:00Z',
        },
        pacienteNome: 'Lucas Mendes',
        geradoEm: now,
      }),
    ).toThrow('vencido ou pendente');
  });

  it('gera laudo clínico com anamnese, CID-10, QR code e escapa XML no carimbo SVG', () => {
    const doc = buildDiagnosticoPdf({
      consulta: finalizedConsulta,
      pacienteNome: 'Lucas Mendes',
      medicoEspecialidade: 'Clínica & Cardiologia',
      anamnese: sampleAnamnese,
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('RELATÓRIO DE DIAGNÓSTICO DO PACIENTE');
    expect(serialized).toContain('1. ANAMNESE E HISTÓRICO CLÍNICO');
    expect(serialized).toContain('Dipirona sódica');
    expect(serialized).toContain('2. DESCRIÇÃO DO DIAGNÓSTICO MÉDICO');
    expect(serialized).toContain('Faringoamigdalite bacteriana aguda (CID-10: J03.9)');
    expect(serialized).toContain('Clínica &amp; Cardiologia');

    expect(buildDiagnosticoFilename('Lucas Mendes', '2026-12-05T14:25:00Z')).toBe(
      'laudo-consulta-lucas-mendes-05-12-2026.pdf',
    );

    expect(() =>
      buildDiagnosticoPdf({
        consulta: { ...finalizedConsulta, finalizada_em: null },
        pacienteNome: 'Lucas Mendes',
        geradoEm: now,
      }),
    ).toThrow('Somente consultas finalizadas');
  });
});
