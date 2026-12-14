import {
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import { AuditoriaEstoqueService } from '../../services/auditoria-estoque.service';
import { TipoMovimentacao } from '../../models/estoque.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { RouterLink } from '@angular/router';
import { Message } from '@openng/optimus-ui/message';
import { Button } from '@openng/optimus-ui/button';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { DatePipe } from '@angular/common';
import { InputText } from '@openng/optimus-ui/inputtext';
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/time/clock.service';
import { MessageService } from '@openng/optimus-ui/api';
import { PdfReportService } from '../../../../core/reports/pdf-report.service';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { filterMovimentacoesByPeriod, isDateRangeInvalid } from '../../utils/movimentacoes-filter';
import {
  buildMovimentacoesExtratoPdf,
  buildMovimentacoesFilename,
} from '../../reports/movimentacoes-pdf.builder';
import {
  paginateItems,
  TablePaginator,
} from '../../../../shared/components/table-paginator/table-paginator';

const TIPO_FILTER_LABELS: Record<'TODOS' | TipoMovimentacao, string> = {
  TODOS: 'Todos os tipos',
  ENTRADA: 'Entradas',
  SAIDA: 'Saídas',
  AJUSTE: 'Ajustes de Inventário',
};

@Component({
  selector: 'app-auditoria-estoque-page',
  templateUrl: './auditoria-estoque.html',
  styleUrl: '../estoque-pages.scss',
  imports: [
    InputText,
    DatePipe,
    StatusBadge,
    RouterLink,
    Message,
    Button,
    PageHeader,
    DatePicker,
    TablePaginator,
  ],
})
export class AuditoriaEstoquePage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly messageService = inject(MessageService);
  private readonly pdfService = inject(PdfReportService);
  protected readonly auditoriaService = inject(AuditoriaEstoqueService);

  private readonly inicioPicker = viewChild<DatePicker>('inicioPicker');
  private readonly fimPicker = viewChild<DatePicker>('fimPicker');

  protected readonly searchTerm = signal('');
  protected readonly tipoFilter = signal<'TODOS' | TipoMovimentacao>('TODOS');
  protected readonly dataInicio = signal<Date | null>(null);
  protected readonly dataFim = signal<Date | null>(null);
  protected readonly pageSize = signal(10);
  protected readonly exportingAction = signal<'OPEN' | 'DOWNLOAD' | null>(null);

  protected readonly maxDate = computed(() => this.clock.now());
  protected readonly hasPeriodFilter = computed(
    () => this.dataInicio() !== null || this.dataFim() !== null,
  );
  protected readonly isInvalidRange = computed(() =>
    isDateRangeInvalid(this.dataInicio(), this.dataFim()),
  );
  protected readonly isExporting = computed(
    () => this.exportingAction() !== null || this.pdfService.isGenerating(),
  );

  protected readonly periodDatePickerPt = computed(() => {
    const invalid = this.isInvalidRange();
    return {
      pcInputText: {
        root: {
          'aria-invalid': invalid ? 'true' : null,
          'aria-describedby': invalid ? 'auditoria-period-error' : null,
        },
      },
    };
  });

  protected readonly periodMovimentacoes = computed(() =>
    filterMovimentacoesByPeriod(
      this.auditoriaService.movimentacoes(),
      this.dataInicio(),
      this.dataFim(),
    ),
  );

  protected readonly totalEntradas = computed(
    () => this.periodMovimentacoes().filter((m) => m.tipo === 'ENTRADA').length,
  );

  protected readonly totalSaidas = computed(
    () => this.periodMovimentacoes().filter((m) => m.tipo === 'SAIDA').length,
  );

  protected readonly totalAjustes = computed(
    () => this.periodMovimentacoes().filter((m) => m.tipo === 'AJUSTE').length,
  );

  protected readonly filteredMovimentacoes = computed(() => {
    const term = this.searchTerm().trim().toLocaleLowerCase();
    const tipo = this.tipoFilter();

    return this.periodMovimentacoes().filter((mov) => {
      if (tipo !== 'TODOS' && mov.tipo !== tipo) return false;
      if (!term) return true;

      return (
        (mov.medicamento?.nome.toLowerCase().includes(term) ?? false) ||
        (mov.medicamento?.codigo_sku.toLowerCase().includes(term) ?? false) ||
        (mov.gerente?.nome_completo.toLowerCase().includes(term) ?? false) ||
        (mov.medico?.nome_completo.toLowerCase().includes(term) ?? false) ||
        (mov.observacao?.toLowerCase().includes(term) ?? false)
      );
    });
  });

  protected readonly currentPage = linkedSignal<
    {
      term: string;
      tipo: 'TODOS' | TipoMovimentacao;
      startMs: number | null;
      endMs: number | null;
      size: number;
      total: number;
    },
    number
  >({
    source: () => ({
      term: this.searchTerm(),
      tipo: this.tipoFilter(),
      startMs: this.dataInicio()?.getTime() ?? null,
      endMs: this.dataFim()?.getTime() ?? null,
      size: this.pageSize(),
      total: this.filteredMovimentacoes().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;

      const filterOrSizeChanged =
        previous.source.term !== src.term ||
        previous.source.tipo !== src.tipo ||
        previous.source.startMs !== src.startMs ||
        previous.source.endMs !== src.endMs ||
        previous.source.size !== src.size;

      if (filterOrSizeChanged) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedMovimentacoes = computed(() =>
    paginateItems(this.filteredMovimentacoes(), this.currentPage(), this.pageSize()),
  );

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.auditoriaService
      .loadMovimentacoes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  protected onTipoFilterChange(event: Event): void {
    this.tipoFilter.set((event.target as HTMLSelectElement).value as 'TODOS' | TipoMovimentacao);
  }

  protected onDataInicioSelect(value: Date): void {
    this.dataInicio.set(value);
  }

  protected onDataFimSelect(value: Date): void {
    this.dataFim.set(value);
  }

  protected onClearPeriod(): void {
    this.dataInicio.set(null);
    this.dataFim.set(null);
    this.inicioPicker()?.writeValue(null);
    this.fimPicker()?.writeValue(null);
  }

  protected formatDelta(tipo: TipoMovimentacao, quantidade: number): string {
    if (tipo === 'ENTRADA') return `+${quantidade}`;
    if (tipo === 'SAIDA') return `-${quantidade}`;
    return `= ${quantidade}`;
  }

  protected async onExportExtrato(action: 'OPEN' | 'DOWNLOAD'): Promise<void> {
    if (this.isExporting() || this.isInvalidRange()) return;

    const rows = this.filteredMovimentacoes();
    if (rows.length === 0) return;

    const user = this.authService.currentUser();
    this.exportingAction.set(action);

    try {
      const now = this.clock.now();
      const doc = buildMovimentacoesExtratoPdf({
        movimentacoes: rows.map((m) => ({
          id: m.id,
          criadoEm: m.criado_em,
          tipo: m.tipo,
          medicamentoNome: m.medicamento?.nome ?? m.medicamento_id,
          medicamentoSku: m.medicamento?.codigo_sku ?? null,
          unidadeMedida: m.medicamento?.unidade_medida ?? null,
          quantidadeAnterior: m.quantidade_anterior,
          quantidadeMovimentada: m.quantidade_movimentada,
          quantidadePosterior: m.quantidade_posterior,
          gerenteNome: m.gerente?.nome_completo ?? 'Gerente de Estoque',
          medicoNome: m.medico?.nome_completo ?? null,
          observacao: m.observacao ?? null,
        })),
        dataInicio: this.dataInicio(),
        dataFim: this.dataFim(),
        tipoFiltroLabel: TIPO_FILTER_LABELS[this.tipoFilter()],
        termoBusca: this.searchTerm().trim() || null,
        emitidoPorNome: user?.fullName ?? 'Gerente de Estoque',
        emitidoPorDocumento: user?.document ?? null,
        geradoEm: now,
      });

      if (action === 'OPEN') {
        await this.pdfService.openPdf(doc);
      } else {
        await this.pdfService.downloadPdf(
          doc,
          buildMovimentacoesFilename(this.dataInicio(), this.dataFim(), now),
        );
      }
    } catch (err: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Não foi possível gerar o extrato',
        detail: err instanceof Error ? err.message : 'Tente novamente em instantes.',
      });
    } finally {
      this.exportingAction.set(null);
    }
  }
}
