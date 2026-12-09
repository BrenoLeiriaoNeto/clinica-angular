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
      quantidadeMovimentada: 140,
      quantidadePosterior: 140,
      gerenteNome: 'Roberto Nogueira',
      medicoNome: null,
      observacao: 'Inventário mensal (caixas avariadas)',
    },
  ];

  it('filtra movimentações por intervalo local inclusivo, aberto e detecta período invertido', () => {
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
    expect(filterMovimentacoesByPeriod(items, inicio, null).map((i) => i.id)).toEqual(['b', 'c']);
    expect(filterMovimentacoesByPeriod(items, null, fim).map((i) => i.id)).toEqual(['a', 'b']);
    expect(filterMovimentacoesByPeriod(items, fim, inicio)).toEqual([]);

    expect(formatPeriodLabel(inicio, fim)).toBe('02/12/2026 a 05/12/2026');
    expect(formatPeriodLabel(inicio, null)).toBe('A partir de 02/12/2026');
    expect(formatPeriodLabel(null, fim)).toBe('Até 05/12/2026');
    expect(formatPeriodLabel(null, null)).toBe('Todo o histórico carregado');
  });

  it('calcula totais operacionais e variação real de ajustes (positivo, negativo e neutro)', () => {
    const summary = summarizeMovimentacoes(sampleRows);
    expect(summary).toEqual({
      totalRegistros: 3,
      entradasCount: 1,
      entradasUnidades: 30,
      saidasCount: 1,
      saidasUnidades: 18,
      ajustesCount: 1,
      ajustesUnidades: -5,
      saldoLiquido: 12,
    });

    const mixedAdjustments: MovimentacaoExtratoRow[] = [
      {
        ...sampleRows[2]!,
        id: 'aj-neg',
        quantidadeAnterior: 145,
        quantidadeMovimentada: 140,
        quantidadePosterior: 140,
      },
      {
        ...sampleRows[2]!,
        id: 'aj-pos',
        quantidadeAnterior: 10,
        quantidadeMovimentada: 18,
        quantidadePosterior: 18,
      },
      {
        ...sampleRows[2]!,
        id: 'aj-zero',
        quantidadeAnterior: 80,
        quantidadeMovimentada: 80,
        quantidadePosterior: 80,
      },
    ];

    const mixedSummary = summarizeMovimentacoes(mixedAdjustments);
    expect(mixedSummary.ajustesCount).toBe(3);
    expect(mixedSummary.ajustesUnidades).toBe(3);
  });

  it('gera definição completa do extrato em A4 retrato com KPIs, termo de busca, tabela e QR code', () => {
    const inicio = new Date(2026, 11, 1);
    const fim = new Date(2026, 11, 9);

    const doc = buildMovimentacoesExtratoPdf({
      movimentacoes: sampleRows,
      dataInicio: inicio,
      dataFim: fim,
      tipoFiltroLabel: 'Todos os tipos',
      termoBusca: 'Amoxicilina',
      emitidoPorNome: 'Roberto Nogueira',
      emitidoPorDocumento: 'MAT-2088',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(doc.pageOrientation).toBe('portrait');
    expect(serialized).toContain('EXTRATO DE MOVIMENTAÇÕES DE ESTOQUE');
    expect(serialized).toContain('01/12/2026 a 09/12/2026');
    expect(serialized).toContain('\\"Amoxicilina\\" • 3 movimentação(ões)');
    expect(serialized).toContain('1. RESUMO OPERACIONAL DO PERÍODO');
    expect(serialized).toContain('+30');
    expect(serialized).toContain('-18');
    expect(serialized).toContain('-5');
    expect(serialized).toContain('+12');
    expect(serialized).toContain('145 → 140');
    expect(serialized).toContain('Dr. Henrique Vasconcelos');
    expect(serialized).toContain('MEDICORE-ERP|AUD-09122026-003');

    expect(buildMovimentacoesFilename(inicio, fim, now)).toBe(
      'extrato-estoque-01-12-2026-a-09-12-2026.pdf',
    );
    expect(buildMovimentacoesFilename(inicio, null, now)).toBe(
      'extrato-estoque-desde-01-12-2026.pdf',
    );
    expect(buildMovimentacoesFilename(null, fim, now)).toBe('extrato-estoque-ate-09-12-2026.pdf');
    expect(buildMovimentacoesFilename(null, null, now)).toBe('extrato-estoque-09-12-2026.pdf');
  });

  it('formata saldo líquido negativo e ajuste positivo/neutro corretamente no documento', () => {
    const doc = buildMovimentacoesExtratoPdf({
      movimentacoes: [
        sampleRows[1]!, // saída -18
        {
          ...sampleRows[2]!,
          id: 'aj-pos',
          quantidadeAnterior: 10,
          quantidadeMovimentada: 14,
          quantidadePosterior: 14,
        },
        {
          ...sampleRows[2]!,
          id: 'aj-zero',
          quantidadeAnterior: 80,
          quantidadeMovimentada: 80,
          quantidadePosterior: 80,
        },
      ],
      dataInicio: null,
      dataFim: null,
      emitidoPorNome: 'Roberto Nogueira',
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('-18');
    expect(serialized).toContain('+4');
    expect(serialized).toContain('80 → 80');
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

  it('ignora registros com criado_em inválido no filtro e trata campos opcionais nulos no extrato', () => {
    const items = [
      { id: 'ok', criado_em: new Date(2026, 11, 5, 10, 0, 0).toISOString() },
      { id: 'broken', criado_em: 'data-invalida' },
    ];
    expect(
      filterMovimentacoesByPeriod(items, new Date(2026, 11, 1), new Date(2026, 11, 9)).map(
        (i) => i.id,
      ),
    ).toEqual(['ok']);

    const doc = buildMovimentacoesExtratoPdf({
      movimentacoes: [
        {
          id: 'mov-min',
          criadoEm: '2026-12-05T10:00:00Z',
          tipo: 'ENTRADA',
          medicamentoNome: 'Paracetamol 750mg',
          medicamentoSku: null,
          unidadeMedida: null,
          quantidadeAnterior: 0,
          quantidadeMovimentada: 10,
          quantidadePosterior: 10,
          gerenteNome: 'Roberto Nogueira',
          medicoNome: null,
          observacao: null,
        },
      ],
      dataInicio: null,
      dataFim: null,
      tipoFiltroLabel: null,
      termoBusca: '   ',
      emitidoPorNome: 'Roberto Nogueira',
      emitidoPorDocumento: null,
      geradoEm: now,
    });

    const serialized = JSON.stringify(doc.content);
    expect(serialized).toContain('Todos os tipos');
    expect(serialized).toContain('1 movimentação(ões) listada(s)');
    expect(serialized).toContain('Não informado');
    expect(serialized).toContain('Paracetamol 750mg');
  });
});
