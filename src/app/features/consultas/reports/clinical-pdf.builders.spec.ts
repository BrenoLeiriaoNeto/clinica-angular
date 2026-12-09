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

  it('gera definição completa de receituário válido (estoque + externo) e nome sanitizado', () => {
    const doc = buildReceituarioPdf({
      receituario: validReceituario,
      pacienteNome: 'Lucas Mendes',
      pacienteDocumento: '***.482.910-**',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('RECEITUÁRIO MÉDICO');
    expect(serialized).toContain('Lucas Mendes');
    expect(serialized).toContain('Amoxicilina 500mg');
    expect(serialized).toContain('Catálogo da Clínica');
    expect(serialized).toContain('Vitamina D 2000UI');
    expect(serialized).toContain('Farmácia Externa');
    expect(serialized).toContain('Manter hidratação.');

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

  it('gera laudo clínico de consulta finalizada com CID-10 e bloqueia consulta em aberto', () => {
    const doc = buildDiagnosticoPdf({
      consulta: finalizedConsulta,
      pacienteNome: 'Lucas Mendes',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('RELATÓRIO DE DIAGNÓSTICO CLÍNICO');
    expect(serialized).toContain('CID-10: J03.9');
    expect(serialized).toContain('Faringoamigdalite bacteriana aguda');
    expect(serialized).toContain('Antibioticoterapia por 7 dias.');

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
