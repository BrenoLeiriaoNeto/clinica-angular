import {
  Component,
  computed,
  DestroyRef,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
  viewChild,
} from '@angular/core';
import {
  Agendamento,
  AgendamentoStatus,
  AgendaSlot,
  getTriagemMeta,
  MedicoResumo,
  TriagemNivel,
} from '../../models/agendamento.model';
import {
  AlteracaoAgendaMode,
  ReagendarDesmarcarDialog,
} from '../../components/reagendar-desmarcar-dialog/reagendar-desmarcar-dialog';
import {
  formatOverdueLabel,
  generateDaySlots,
  getNextBusinessDay,
  getOverdueMinutes,
  isWeekend,
  normalizeLocalDate,
  toLocalDateKey,
} from '../../utils/agenda-rules';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { PacientesService } from '../../../pacientes/services/pacientes.service';
import { AgendamentosService } from '../../services/agendamentos.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TriagemCheckinDialog } from '../../components/triagem-checkin-dialog/triagem-checkin-dialog';
import { AgendamentoFormDialog } from '../../components/agendamento-form-dialog/agendamento-form-dialog';
import { Button } from '@openng/optimus-ui/button';
import { DatePipe } from '@angular/common';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { HasRoleDirective } from '../../../../shared/directives/has-role.directive';
import { AgendaSlotCard } from '../../components/agenda-slot-card/agenda-slot-card';
import { Message } from '@openng/optimus-ui/message';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { ClockService } from '../../../../core/time/clock.service';
import { Tooltip } from '@openng/optimus-ui/tooltip';
import {
  paginateItems,
  TablePaginator,
} from '../../../../shared/components/table-paginator/table-paginator';

type AgendaTab = 'GRADE' | 'FILA' | 'SOLICITACOES';

const QUEUE_STATUS_ORDER: Record<AgendamentoStatus, number> = {
  EM_ATENDIMENTO: 1,
  CONFIRMADO: 2,
  AGENDADO: 3,
  REAGENDAMENTO_SOLICITADO: 4,
  CONCLUIDO: 5,
  CANCELADO: 6,
  FALTA_COBRADA: 7,
};

@Component({
  selector: 'app-agenda-page',
  templateUrl: './agenda.html',
  styleUrl: './agenda.scss',
  imports: [
    ReagendarDesmarcarDialog,
    HasRoleDirective,
    TriagemCheckinDialog,
    DatePipe,
    AgendamentoFormDialog,
    Button,
    StatusBadge,
    AgendaSlotCard,
    DatePicker,
    Message,
    PageHeader,
    Tooltip,
    TablePaginator,
  ],
})
export class AgendaPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);
  protected readonly agendamentosService = inject(AgendamentosService);
  protected readonly pacientesService = inject(PacientesService);

  private readonly datePickerRef = viewChild(DatePicker);

  protected readonly initialDate = getNextBusinessDay();
  protected readonly selectedDate = signal<Date>(this.initialDate);
  protected readonly activeTab = signal<AgendaTab>('GRADE');
  protected readonly queueMedicoFilter = signal<string>('TODOS');
  protected readonly filaPageSize = signal(10);
  protected readonly solicitacoesPageSize = signal(10);

  protected readonly agendamentoDialogVisible = signal(false);
  protected readonly triagemDialogVisible = signal(false);
  protected readonly alteracaoDialogVisible = signal(false);

  protected readonly preselectedTime = signal<string | null>(null);
  protected readonly selectedAgendamento = signal<Agendamento | null>(null);
  protected readonly alteracaoInitialMode = signal<AlteracaoAgendaMode>('REAGENDAR');

  readonly medicoId = input<string | undefined>(undefined);

  protected readonly isRecepcionista = computed(() =>
    this.authService.hasAnyRole(['RECEPCIONISTA']),
  );

  protected readonly isMedico = computed(() => this.authService.hasAnyRole(['MEDICO']));

  protected readonly selectedMedicoId = linkedSignal<
    {
      isMedico: boolean;
      userId: string | null;
      medicos: MedicoResumo[];
      queryMedicoId: string | undefined;
    },
    string | null
  >({
    source: () => ({
      isMedico: this.isMedico(),
      userId: this.authService.currentUser()?.id ?? null,
      medicos: this.agendamentosService.medicos(),
      queryMedicoId: this.medicoId(),
    }),
    computation: (src, previous) => {
      if (src.isMedico) {
        return src.userId;
      }

      const prevId = previous?.value ?? null;
      const prevQuery = previous?.source.queryMedicoId;

      if (
        src.queryMedicoId &&
        src.medicos.some((m) => m.id === src.queryMedicoId) &&
        (!prevId || src.queryMedicoId !== prevQuery)
      ) {
        return src.queryMedicoId;
      }

      if (prevId && src.medicos.some((m) => m.id === prevId)) {
        return prevId;
      }

      return src.medicos[0]?.id ?? null;
    },
  });

  protected readonly pageSubtitle = computed(() =>
    this.isMedico()
      ? 'Sua agenda clínica completa com status de atendimento (modo consulta)'
      : 'Grade de turnos (08h-12h e 13:30-19h), check-in com triagem rápida e reagendamentos',
  );

  protected readonly selectedDateKey = computed(() => toLocalDateKey(this.selectedDate()));
  protected readonly isSelectedDateWeekend = computed(() => isWeekend(this.selectedDate()));

  protected readonly activeMedico = computed(() => {
    const id = this.selectedMedicoId();
    if (!id) return null;

    return this.agendamentosService.medicos().find((m) => m.id === id) ?? null;
  });

  protected readonly daySlots = computed<AgendaSlot[]>(() => {
    const medicoId = this.selectedMedicoId();
    if (!medicoId) return [];

    return generateDaySlots(
      this.selectedDate(),
      this.agendamentosService.agendamentos(),
      medicoId,
      this.clock.now(),
    );
  });

  protected readonly morningSlots = computed(() =>
    this.daySlots().filter((slot) => slot.turno === 'MANHA'),
  );

  protected readonly afternoonSlots = computed(() =>
    this.daySlots().filter((slot) => slot.turno === 'TARDE'),
  );

  protected readonly totalSlotsLivres = computed(
    () => this.daySlots().filter((slot) => slot.state === 'DISPONIVEL').length,
  );

  protected readonly totalSlotsOcupados = computed(
    () => this.daySlots().filter((slot) => slot.state === 'OCUPADO').length,
  );

  protected readonly filaDoDiaOrdenada = computed(() => {
    const currentUser = this.authService.currentUser();
    const medicoFilter = this.queueMedicoFilter();

    return [...this.agendamentosService.filaDoDia()]
      .filter((ag) => {
        if (this.isMedico() && currentUser) {
          return ag.medico_id === currentUser.id;
        }
        if (medicoFilter !== 'TODOS') {
          return ag.medico_id === medicoFilter;
        }
        return true;
      })
      .sort((a, b) => {
        const statusDiff = QUEUE_STATUS_ORDER[a.status] - QUEUE_STATUS_ORDER[b.status];
        if (statusDiff !== 0) return statusDiff;

        if (a.status === 'CONFIRMADO' && b.status === 'CONFIRMADO') {
          const prioA = getTriagemMeta(a.classificacao_triagem)?.prioridade ?? 99;
          const prioB = getTriagemMeta(b.classificacao_triagem)?.prioridade ?? 99;
          if (prioA !== prioB) return prioA - prioB;
        }

        return new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime();
      });
  });

  protected readonly filaPage = linkedSignal<
    { medico: string; size: number; total: number },
    number
  >({
    source: () => ({
      medico: this.queueMedicoFilter(),
      size: this.filaPageSize(),
      total: this.filaDoDiaOrdenada().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;
      if (previous.source.medico !== src.medico || previous.source.size !== src.size) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedFilaDoDia = computed(() =>
    paginateItems(this.filaDoDiaOrdenada(), this.filaPage(), this.filaPageSize()),
  );

  protected readonly solicitacoesPage = linkedSignal<{ size: number; total: number }, number>({
    source: () => ({
      size: this.solicitacoesPageSize(),
      total: this.agendamentosService.solicitacoesReagendamento().length,
    }),
    computation: (src, previous) => {
      const totalPages = Math.max(1, Math.ceil(src.total / Math.max(1, src.size)));
      if (!previous) return 1;
      if (previous.source.size !== src.size) return 1;
      return Math.min(Math.max(1, previous.value), totalPages);
    },
  });

  protected readonly paginatedSolicitacoes = computed(() =>
    paginateItems(
      this.agendamentosService.solicitacoesReagendamento(),
      this.solicitacoesPage(),
      this.solicitacoesPageSize(),
    ),
  );

  protected readonly totalConfirmadosHoje = computed(
    () =>
      this.filaDoDiaOrdenada().filter(
        (ag) => ag.status === 'CONFIRMADO' || ag.status === 'EM_ATENDIMENTO',
      ).length,
  );

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.agendamentosService
      .loadMedicos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    this.agendamentosService
      .loadAgendamentos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    if (this.isRecepcionista()) {
      this.pacientesService
        .loadPacientes()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected selectTab(tab: AgendaTab): void {
    this.activeTab.set(tab);
  }

  protected onDateSelect(date: Date): void {
    this.selectedDate.set(normalizeLocalDate(date));
  }

  protected goToNextBusinessDay(): void {
    const next = getNextBusinessDay();
    this.selectedDate.set(next);
    this.datePickerRef()?.writeValue(next);
  }

  protected onMedicoSelectChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    this.selectedMedicoId.set(value || null);
  }

  protected onQueueMedicoFilterChange(event: Event): void {
    this.queueMedicoFilter.set((event.target as HTMLSelectElement).value);
  }

  protected openNovoAgendamento(horaInicio: string | null = null): void {
    this.preselectedTime.set(horaInicio);
    this.agendamentoDialogVisible.set(true);
  }

  protected openTriagemDialog(agendamento: Agendamento): void {
    this.selectedAgendamento.set(agendamento);
    this.triagemDialogVisible.set(true);
  }

  protected openAlteracaoDialog(agendamento: Agendamento, mode: AlteracaoAgendaMode): void {
    this.selectedAgendamento.set(agendamento);
    this.alteracaoInitialMode.set(mode);
    this.alteracaoDialogVisible.set(true);
  }

  protected getTriagemLabel(nivel: TriagemNivel | null | undefined): string | null {
    return getTriagemMeta(nivel)?.label ?? null;
  }

  protected canEditAppointment(ag: Agendamento): boolean {
    return ag.status !== 'CONCLUIDO' && ag.status !== 'CANCELADO' && ag.status !== 'FALTA_COBRADA';
  }

  protected getOverdueLabel(ag: Agendamento): string | null {
    const mins = getOverdueMinutes(ag, this.clock.now());
    return mins !== null ? formatOverdueLabel(mins) : null;
  }
}
