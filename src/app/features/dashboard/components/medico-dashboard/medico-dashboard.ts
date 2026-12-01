import { Component, computed, DestroyRef, inject, OnInit } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { Router, RouterLink } from '@angular/router';
import { AgendamentosService } from '../../../agendamentos/services/agendamentos.service';
import {
  getClinicShiftStatus,
  getFirstName,
  getGreetingByHour,
  isHighPriorityTriage,
  sortAppointmentsForTimeline,
} from '../../utils/dashboard-utils';
import { Agendamento, getTriagemMeta } from '../../../agendamentos/models/agendamento.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { TimelineAppointmentCard } from '../timeline-appointment-card/timeline-appointment-card';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Message } from '@openng/optimus-ui/message';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { DatePipe } from '@angular/common';
import { ClockService } from '../../../../core/time/clock.service';

@Component({
  imports: [
    DatePipe,
    RouterLink,
    TimelineAppointmentCard,
    Button,
    StatusBadge,
    Message,
    PageHeader,
  ],
  selector: 'app-medico-dashboard',
  styleUrl: './medico-dashboard.scss',
  templateUrl: './medico-dashboard.html',
})
export class MedicoDashboard implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly clock = inject(ClockService);
  protected readonly agendamentosService = inject(AgendamentosService);

  protected readonly today = this.clock.now;
  protected readonly shiftStatus = computed(() => getClinicShiftStatus(this.today()));

  protected readonly headerTitle = computed(() => {
    const firstName = getFirstName(this.authService.currentUser()?.fullName);
    return `${getGreetingByHour(this.today())}, ${firstName}`;
  });

  protected readonly minhaFilaHoje = computed(() => {
    const myId = this.authService.currentUser()?.id;
    if (!myId) return [];

    const ownToday = this.agendamentosService.filaDoDia().filter((ag) => ag.medico_id === myId);

    return sortAppointmentsForTimeline(ownToday);
  });

  protected readonly emAtendimento = computed(
    () => this.minhaFilaHoje().find((ag) => ag.status === 'EM_ATENDIMENTO') ?? null,
  );

  protected readonly aguardando = computed(() =>
    this.minhaFilaHoje().filter((ag) => ag.status === 'CONFIRMADO'),
  );

  protected readonly altaPrioridadeCount = computed(
    () => this.aguardando().filter((ag) => isHighPriorityTriage(ag)).length,
  );

  protected readonly concluidasHojeCount = computed(
    () => this.minhaFilaHoje().filter((ag) => ag.status === 'CONCLUIDO').length,
  );

  protected readonly pacienteEmDestaque = computed(
    () => this.emAtendimento() ?? this.aguardando()[0] ?? null,
  );

  protected readonly destaqueTriagem = computed(() =>
    getTriagemMeta(this.pacienteEmDestaque()?.classificacao_triagem),
  );

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.agendamentosService
      .loadAgendamentos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected onOpenConsultation(agendamento: Agendamento): void {
    this.router.navigate(['/receituarios'], {
      queryParams: { agendamentoId: agendamento.id },
    });
  }
}
