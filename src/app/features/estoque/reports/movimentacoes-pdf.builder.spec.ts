import {
  filterMovimentacoesByPeriod,
  formatPeriodLabel,
  isDateRangeInvalid,
} from '../utils/movimentacoes-filter';
import {
  buildMovimentacoesExtratoPdf,
  buildMovimentacoesFilename,
  MovimentacaoExtratoRow,
  summarizeMovimentacoes,
} from './movimentacoes-pdf.builder';

describe('Movimentacoes Filter & PDF Builder', () => {
  const now = new Date(2026, 11, 9, 14, 30, 0);

  const sampleRows: MovimentacaoExtratoRow[] = [
    {
      id: 'mov-1',
      criadoEm: '2026-12-01T10:00:00Z',
      tipo: 'ENTRADA',
      medicamentoNome: 'Amoxicilina 500mg',
      medicamentoSku: 'MED-001',
      unidadeMedida: 'Caixa c/ 21 caps',
      quantidadeAnterior: 20,
      quantidadeMovimentada: 30,
      quantidadePosterior: 50,
      gerenteNome: 'Roberto Nogueira',
      medicoNome: null,
      observacao: 'Recebimento do pedido #abc12345',
    },
    {
      id: 'mov-2',
      criadoEm: '2026-12-05T15:20:00Z',
      tipo: 'SAIDA',
      medicamentoNome: 'Amoxicilina 500mg',
      medicamentoSku: 'MED-001',
      unidadeMedida: 'Caixa c/ 21 caps',
      quantidadeAnterior: 50,
      quantidadeMovimentada: 18,
      quantidadePosterior: 32,
      gerenteNome: 'Roberto Nogueira',
      medicoNome: 'Dr. Henrique Vasconcelos',
      observacao: 'Dispensação ambulatorial',
    },
    {
      id: 'mov-3',
      criadoEm: '2026-12-08T18:45:00Z',
      tipo: 'AJUSTE',
      medicamentoNome: 'Dipirona Monoidratada 1g',
      medicamentoSku: 'MED-002',
      unidadeMedida: 'Caixa c/ 10 comp',
      quantidadeAnterior: 145,
      quantidadeMovimentada: 5,
      quantidadePosterior: 140,
      gerenteNome: 'Roberto Nogueira',
      medicoNome: null,
      observacao: 'Inventário mensal (caixas avariadas)',
    },
  ];

  it('filtra movimentações por intervalo local inclusivo e detecta período invertido', () => {
    const items = [
      { id: 'a', criado_em: new Date(2026, 11, 1, 9, 0, 0).toISOString() },
      { id: 'b', criado_em: new Date(2026, 11, 5, 23, 30, 0).toISOString() },
      { id: 'c', criado_em: new Date(2026, 11, 9, 8, 0, 0).toISOString() },
    ];

    const inicio = new Date(2026, 11, 2);
    const fim = new Date(2026, 11, 5);

    expect(isDateRangeInvalid(inicio, fim)).toBe(false);
    expect(isDateRangeInvalid(fim, inicio)).toBe(true);
    expect(filterMovimentacoesByPeriod(items, inicio, fim).map((i) => i.id)).toEqual(['b']);
    expect(filterMovimentacoesByPeriod(items, fim, inicio)).toEqual([]);
    expect(formatPeriodLabel(inicio, fim)).toBe('02/12/2026 a 05/12/2026');
    expect(formatPeriodLabel(null, null)).toBe('Todo o histórico carregado');
  });

  it('calcula totais operacionais (entradas, saídas, ajustes e saldo líquido)', () => {
    const summary = summarizeMovimentacoes(sampleRows);
    expect(summary).toEqual({
      totalRegistros: 3,
      entradasCount: 1,
      entradasUnidades: 30,
      saidasCount: 1,
      saidasUnidades: 18,
      ajustesCount: 1,
      ajustesUnidades: 5,
      saldoLiquido: 12,
    });
  });

  it('gera definição completa do extrato em A4 retrato com KPIs, tabela e QR code', () => {
    const inicio = new Date(2026, 11, 1);
    const fim = new Date(2026, 11, 9);

    const doc = buildMovimentacoesExtratoPdf({
      movimentacoes: sampleRows,
      dataInicio: inicio,
      dataFim: fim,
      tipoFiltroLabel: 'Todos os tipos',
      emitidoPorNome: 'Roberto Nogueira',
      emitidoPorDocumento: 'MAT-2088',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(doc.pageOrientation).toBe('portrait');
    expect(serialized).toContain('EXTRATO DE MOVIMENTAÇÕES DE ESTOQUE');
    expect(serialized).toContain('01/12/2026 a 09/12/2026');
    expect(serialized).toContain('1. RESUMO OPERACIONAL DO PERÍODO');
    expect(serialized).toContain('+30');
    expect(serialized).toContain('-18');
    expect(serialized).toContain('+12');
    expect(serialized).toContain('Amoxicilina 500mg');
    expect(serialized).toContain('145 → 140');
    expect(serialized).toContain('Dr. Henrique Vasconcelos');
    expect(serialized).toContain('MEDICORE-ERP|AUD-09122026-003');

    expect(buildMovimentacoesFilename(inicio, fim, now)).toBe(
      'extrato-estoque-01-12-2026-a-09-12-2026.pdf',
    );
    expect(buildMovimentacoesFilename(null, null, now)).toBe('extrato-estoque-09-12-2026.pdf');
  });

  it('bloqueia geração quando não há movimentações no recorte', () => {
    expect(() =>
      buildMovimentacoesExtratoPdf({
        movimentacoes: [],
        dataInicio: null,
        dataFim: null,
        emitidoPorNome: 'Roberto Nogueira',
        geradoEm: now,
      }),
    ).toThrow('Não há movimentações no período selecionado');
  });
});
