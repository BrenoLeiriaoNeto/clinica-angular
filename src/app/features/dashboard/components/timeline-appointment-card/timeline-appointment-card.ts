import { Component, computed, inject, input, output } from '@angular/core';
import { Agendamento, getTriagemMeta } from '../../../agendamentos/models/agendamento.model';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { DatePipe } from '@angular/common';
import { formatOverdueLabel, getOverdueMinutes } from '../../../agendamentos/utils/agenda-rules';
import { ClockService } from '../../../../core/time/clock.service';
import { Tooltip } from '@openng/optimus-ui/tooltip';

export type TimelineCardMode = 'RECEPTION' | 'DOCTOR';

@Component({
  selector: 'app-timeline-appointment-card',
  imports: [DatePipe, Button, StatusBadge, Tooltip],
  templateUrl: './timeline-appointment-card.html',
  styleUrl: './timeline-appointment-card.scss',
})
export class TimelineAppointmentCard {
  private readonly clock = inject(ClockService);

  readonly agendamento = input.required<Agendamento>();
  readonly mode = input<TimelineCardMode>('RECEPTION');
  readonly showMedico = input(true);

  readonly checkin = output<Agendamento>();
  readonly reschedule = output<Agendamento>();
  readonly cancelAppointment = output<Agendamento>();
  readonly openConsultation = output<Agendamento>();

  protected readonly triagemMeta = computed(() =>
    getTriagemMeta(this.agendamento().classificacao_triagem),
  );

  protected readonly patientName = computed(
    () => this.agendamento().paciente?.nome_completo ?? 'Paciente',
  );

  protected readonly canModify = computed(() => {
    const status = this.agendamento().status;

    return status !== 'CONCLUIDO' && status !== 'CANCELADO' && status !== 'FALTA_COBRADA';
  });

  protected readonly overdueLabel = computed(() => {
    const mins = getOverdueMinutes(this.agendamento(), this.clock.now());

    return mins !== null ? formatOverdueLabel(mins) : null;
  });
}
