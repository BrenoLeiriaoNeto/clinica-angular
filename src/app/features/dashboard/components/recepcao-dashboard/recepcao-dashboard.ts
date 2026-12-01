import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { AgendamentosService } from '../../../agendamentos/services/agendamentos.service';
import { PacientesService } from '../../../pacientes/services/pacientes.service';
import { getNextBusinessDay, toLocalDateKey } from '../../../agendamentos/utils/agenda-rules';
import {
  buildDoctorOccupancySummaries,
  getClinicShiftStatus,
  getFirstName,
  getGreetingByHour,
  isHighPriorityTriage,
  sortAppointmentsForTimeline,
} from '../../utils/dashboard-utils';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import {
  AlteracaoAgendaMode,
  ReagendarDesmarcarDialog,
} from '../../../agendamentos/components/reagendar-desmarcar-dialog/reagendar-desmarcar-dialog';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { TriagemCheckinDialog } from '../../../agendamentos/components/triagem-checkin-dialog/triagem-checkin-dialog';
import { PacienteFormDialog } from '../../../pacientes/components/paciente-form-dialog/paciente-form-dialog';
import { AgendamentoFormDialog } from '../../../agendamentos/components/agendamento-form-dialog/agendamento-form-dialog';
import { Button } from '@openng/optimus-ui/button';
import { TimelineAppointmentCard } from '../timeline-appointment-card/timeline-appointment-card';
import { DoctorOccupancyCard } from '../doctor-occupancy-card/doctor-occupancy-card';
import { Message } from '@openng/optimus-ui/message';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { RouterLink } from '@angular/router';
import { ClockService } from '../../../../core/time/clock.service';

@Component({
  imports: [
    DatePipe,
    ReagendarDesmarcarDialog,
    TriagemCheckinDialog,
    PacienteFormDialog,
    AgendamentoFormDialog,
    Button,
    TimelineAppointmentCard,
    DoctorOccupancyCard,
    Message,
    PageHeader,
    RouterLink,
  ],
  selector: 'app-recepcao-dashboard',
  styleUrl: './recepcao-dashboard.scss',
  templateUrl: './recepcao-dashboard.html',
})
export class RecepcaoDashboard implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);
  protected readonly agendamentosService = inject(AgendamentosService);
  protected readonly pacientesService = inject(PacientesService);

  protected readonly today = this.clock.now;
  protected readonly nextBusinessDateKey = computed(() =>
    toLocalDateKey(getNextBusinessDay(this.today())),
  );
  protected readonly shiftStatus = computed(() => getClinicShiftStatus(this.today()));
  protected readonly timelineMedicoFilter = signal('TODOS');

  protected readonly agendamentoDialogVisible = signal(false);
  protected readonly pacienteDialogVisible = signal(false);
  protected readonly triagemDialogVisible = signal(false);
  protected readonly alteracaoDialogVisible = signal(false);

  protected readonly selectedAgendamento = signal<Agendamento | null>(null);
  protected readonly alteracaoInitialMode = signal<AlteracaoAgendaMode>('REAGENDAR');

  protected readonly headerTitle = computed(() => {
    const firstName = getFirstName(this.authService.currentUser()?.fullName);
    return `${getGreetingByHour(this.today())}, ${firstName}`;
  });

  protected readonly filaDoDiaOrdenada = computed(() =>
    sortAppointmentsForTimeline(this.agendamentosService.filaDoDia()),
  );

  protected readonly timelineFiltrada = computed(() => {
    const medicoId = this.timelineMedicoFilter();
    const items = this.filaDoDiaOrdenada();
    if (medicoId === 'TODOS') return items;

    return items.filter((ag) => ag.medico_id === medicoId);
  });

  protected readonly confirmadosHoje = computed(() =>
    this.filaDoDiaOrdenada().filter((ag) => ag.status === 'CONFIRMADO'),
  );

  protected readonly altaPrioridadeCount = computed(
    () => this.confirmadosHoje().filter((ag) => isHighPriorityTriage(ag)).length,
  );

  protected readonly emAtendimentoHoje = computed(() =>
    this.filaDoDiaOrdenada().filter((ag) => ag.status === 'EM_ATENDIMENTO'),
  );

  protected readonly concluidosHojeCount = computed(
    () => this.filaDoDiaOrdenada().filter((ag) => ag.status === 'CONCLUIDO').length,
  );

  protected readonly doctorSummaries = computed(() =>
    buildDoctorOccupancySummaries(
      this.agendamentosService.medicos(),
      this.agendamentosService.agendamentos(),
      this.today(),
    ),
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

    this.pacientesService
      .loadPacientes()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected onTimelineMedicoFilterChange(event: Event): void {
    this.timelineMedicoFilter.set((event.target as HTMLSelectElement).value);
  }

  protected openNovoAgendamento(): void {
    this.agendamentoDialogVisible.set(true);
  }

  protected openNovoPaciente(): void {
    this.pacienteDialogVisible.set(true);
  }

  protected openTriagemDialog(ag: Agendamento): void {
    this.selectedAgendamento.set(ag);
    this.triagemDialogVisible.set(true);
  }

  protected openAlteracaoDialog(ag: Agendamento, mode: AlteracaoAgendaMode): void {
    this.selectedAgendamento.set(ag);
    this.alteracaoInitialMode.set(mode);
    this.alteracaoDialogVisible.set(true);
  }
}
