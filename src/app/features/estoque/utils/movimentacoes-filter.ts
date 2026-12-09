import { formatPdfDate } from '../../../core/reports/pdf-theme';

export function startOfLocalDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0).getTime();
}

export function endOfLocalDayMs(date: Date): number {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999).getTime();
}

export function isDateRangeInvalid(dataInicio: Date | null, dataFim: Date | null): boolean {
  if (!dataInicio || !dataFim) return false;
  return startOfLocalDayMs(dataInicio) > startOfLocalDayMs(dataFim);
}

export function filterMovimentacoesByPeriod<T extends { criado_em: string }>(
  items: readonly T[],
  dataInicio: Date | null,
  dataFim: Date | null,
): T[] {
  if (isDateRangeInvalid(dataInicio, dataFim)) return [];

  const minMs = dataInicio ? startOfLocalDayMs(dataInicio) : null;
  const maxMs = dataFim ? endOfLocalDayMs(dataFim) : null;

  if (minMs === null && maxMs === null) return [...items];

  return items.filter((item) => {
    const ts = new Date(item.criado_em).getTime();
    if (Number.isNaN(ts)) return false;
    if (minMs !== null && ts < minMs) return false;
    if (maxMs !== null && ts > maxMs) return false;
    return true;
  });
}

export function formatPeriodLabel(dataInicio: Date | null, dataFim: Date | null): string {
  if (dataInicio && dataFim) {
    return `${formatPdfDate(dataInicio)} a ${formatPdfDate(dataFim)}`;
  }
  if (dataInicio) {
    return `A partir de ${formatPdfDate(dataInicio)}`;
  }
  if (dataFim) {
    return `Até ${formatPdfDate(dataFim)}`;
  }
  return 'Todo o histórico carregado';
}
