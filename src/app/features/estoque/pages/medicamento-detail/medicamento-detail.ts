import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { MedicamentosService } from '../../services/medicamentos.service';
import { AuditoriaEstoqueService } from '../../services/auditoria-estoque.service';
import { PedidosEstoqueService } from '../../services/pedidos-estoque.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TipoMovimentacao } from '../../models/estoque.model';
import { Message } from '@openng/optimus-ui/message';
import { PedidoFormDialog } from '../../components/pedido-form-dialog/pedido-form-dialog';
import { MovimentacaoDialog } from '../../components/movimentacao-dialog/movimentacao-dialog';
import { MedicamentoFormDialog } from '../../components/medicamento-form-dialog/medicamento-form-dialog';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Button } from '@openng/optimus-ui/button';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { DatePipe } from '@angular/common';
import { HasRoleDirective } from '../../../../shared/directives/has-role.directive';
import { AuthService } from '../../../../core/auth/auth.service';
import {
  paginateItems,
  TablePaginator,
} from '../../../../shared/components/table-paginator/table-paginator';

@Component({
  selector: 'app-medicamento-detail-page',
  templateUrl: './medicamento-detail.html',
  styleUrl: '../estoque-pages.scss',
  imports: [
    DatePipe,
    RouterLink,
    HasRoleDirective,
    Message,
    PedidoFormDialog,
    MovimentacaoDialog,
    MedicamentoFormDialog,
    StatusBadge,
    Button,
    PageHeader,
    TablePaginator,
  ],
})
export class MedicamentoDetailPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);

  protected readonly medicamentosService = inject(MedicamentosService);
  protected readonly auditoriaService = inject(AuditoriaEstoqueService);
  protected readonly pedidosService = inject(PedidosEstoqueService);

  readonly id = input<string>();

  protected readonly formDialogVisible = signal(false);
  protected readonly movDialogVisible = signal(false);
  protected readonly pedidoDialogVisible = signal(false);
  protected readonly movPageSize = signal(10);
  protected readonly pedidosPageSize = signal(10);

  protected readonly canViewAuditoria = computed((): boolean =>
    this.authService.hasAnyRole(['GERENTE_ESTOQUE']),
  );

  protected readonly canViewPedidos = computed((): boolean =>
    this.authService.hasAnyRole(['GERENTE_ESTOQUE', 'MEDICO']),
  );

  protected readonly medicamento = computed(() => {
    const medId = this.id();
    if (!medId) return null;

    return this.medicamentosService.medicamentos().find((item) => item.id === medId) ?? null;
  });

  protected readonly movimentacoesDoItem = computed(() => {
    const medId = this.id();
    if (!medId) return [];

    return this.auditoriaService.movimentacoes().filter((mov) => mov.medicamento_id === medId);
  });

  protected readonly pedidosDoItem = computed(() => {
    const medId = this.id();
    if (!medId) return [];

    return this.pedidosService.pedidos().filter((pedido) => pedido.medicamento_id === medId);
  });

  protected readonly movPage = linkedSignal<
    { id: string | undefined; size: number; total: number },
    number
  >({
    source: () => ({
      id: this.id(),
      size: this.movPageSize(),
      total: this.movimentacoesDoItem().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;
      if (previous.source.id !== src.id || previous.source.size !== src.size) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedMovimentacoes = computed(() =>
    paginateItems(this.movimentacoesDoItem(), this.movPage(), this.movPageSize()),
  );

  protected readonly pedidosPage = linkedSignal<
    { id: string | undefined; size: number; total: number },
    number
  >({
    source: () => ({
      id: this.id(),
      size: this.pedidosPageSize(),
      total: this.pedidosDoItem().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;
      if (previous.source.id !== src.id || previous.source.size !== src.size) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedPedidos = computed(() =>
    paginateItems(this.pedidosDoItem(), this.pedidosPage(), this.pedidosPageSize()),
  );

  protected readonly deficitParaMinimo = computed(() => {
    const med = this.medicamento();
    if (!med) return 0;

    return Math.max(0, med.estoque_minimo - med.quantidade_atual);
  });

  ngOnInit(): void {
    this.medicamentosService
      .loadMedicamentos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    if (this.canViewAuditoria()) {
      this.auditoriaService
        .loadMovimentacoes()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }

    if (this.canViewPedidos()) {
      this.pedidosService
        .loadPedidos()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected formatDelta(tipo: TipoMovimentacao, quantidade: number): string {
    if (tipo === 'ENTRADA') return `+${quantidade}`;
    if (tipo === 'SAIDA') return `-${quantidade}`;
    return `= ${quantidade}`;
  }

  protected onMovimentacaoConcluida(): void {
    if (this.canViewAuditoria() && this.auditoriaService.movimentacoes().length === 0) {
      this.auditoriaService
        .loadMovimentacoes()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }
}
