import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { PacientesService } from '../../services/pacientes.service';
import { PacienteAgendamentoResumo } from '../../models/paciente.model';
import { calculateAge, formatDateOnlyBr } from '../../utils/paciente-validators';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { finalize } from 'rxjs';
import { Message } from '@openng/optimus-ui/message';
import { PacienteFormDialog } from '../../components/paciente-form-dialog/paciente-form-dialog';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Button } from '@openng/optimus-ui/button';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import {
  paginateItems,
  TablePaginator,
} from '../../../../shared/components/table-paginator/table-paginator';

@Component({
  selector: 'app-paciente-detail-page',
  templateUrl: './paciente-detail.html',
  imports: [
    Message,
    RouterLink,
    PacienteFormDialog,
    DatePipe,
    StatusBadge,
    Button,
    PageHeader,
    TablePaginator,
  ],
})
export class PacienteDetailPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  protected readonly pacientesService = inject(PacientesService);

  readonly id = input<string>();

  protected readonly formDialogVisible = signal(false);
  protected readonly agendamentos = signal<PacienteAgendamentoResumo[]>([]);
  protected readonly pageSize = signal(10);
  protected readonly isLoadingAgendamentos = signal(false);
  protected readonly agendamentosError = signal<string | null>(null);

  protected readonly paciente = computed(() => {
    const pacId = this.id();
    if (!pacId) return null;

    return this.pacientesService.pacientes().find((item) => item.id === pacId) ?? null;
  });

  protected readonly idade = computed(() => calculateAge(this.paciente()?.data_nascimento));

  protected readonly dataNascimentoFormatada = computed(() =>
    formatDateOnlyBr(this.paciente()?.data_nascimento),
  );

  protected readonly totalConcluidas = computed(
    () => this.agendamentos().filter((ag) => ag.status === 'CONCLUIDO').length,
  );

  protected readonly currentPage = linkedSignal<
    { id: string | undefined; size: number; total: number },
    number
  >({
    source: () => ({
      id: this.id(),
      size: this.pageSize(),
      total: this.agendamentos().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;
      if (previous.source.id !== src.id || previous.source.size !== src.size) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedAgendamentos = computed(() =>
    paginateItems(this.agendamentos(), this.currentPage(), this.pageSize()),
  );

  constructor() {
    effect(() => {
      const pacId = this.id();
      if (!pacId) {
        this.agendamentos.set([]);
        return;
      }

      untracked(() => this.fetchAgendamentos(pacId));
    });
  }

  ngOnInit(): void {
    this.pacientesService
      .loadPacientes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  private fetchAgendamentos(pacienteId: string): void {
    this.isLoadingAgendamentos.set(true);
    this.agendamentosError.set(null);

    this.pacientesService
      .loadAgendamentosDoPaciente(pacienteId)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isLoadingAgendamentos.set(false)),
      )
      .subscribe({
        next: (items) => this.agendamentos.set(items),
        error: () => {
          this.agendamentos.set([]);
          this.agendamentosError.set('Não foi possível carregar o histórico de agendamentos.');
        },
      });
  }
}
