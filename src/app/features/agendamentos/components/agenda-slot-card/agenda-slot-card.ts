import { Component, computed, inject, input, output } from '@angular/core';
import { Agendamento, AgendaSlot, getTriagemMeta } from '../../models/agendamento.model';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { formatOverdueLabel, getOverdueMinutes } from '../../utils/agenda-rules';
import { DatePipe } from '@angular/common';
import { ClockService } from '../../../../core/time/clock.service';
import { Tooltip } from '@openng/optimus-ui/tooltip';

@Component({
  selector: 'app-agenda-slot-card',
  imports: [DatePipe, Button, StatusBadge, Tooltip],
  templateUrl: './agenda-slot-card.html',
  styleUrl: './agenda-slot-card.scss',
})
export class AgendaSlotCard {
  private readonly clock = inject(ClockService);

  readonly slot = input.required<AgendaSlot>();
  readonly canManage = input<boolean>(false);

  readonly schedule = output<string>();
  readonly triage = output<Agendamento>();
  readonly reschedule = output<Agendamento>();
  readonly cancelAppointment = output<Agendamento>();

  protected readonly triagemMeta = computed(() =>
    getTriagemMeta(this.slot().agendamento?.classificacao_triagem),
  );

  protected readonly overdueLabel = computed(() => {
    const ag = this.slot().agendamento;
    if (!ag) return null;
    const mins = getOverdueMinutes(ag, this.clock.now());
    return mins !== null ? formatOverdueLabel(mins) : null;
  });

  protected readonly ultimoCancelado = computed(() => this.slot().historicoCancelados[0] ?? null);

  protected readonly canEdit = computed(() => {
    const status = this.slot().agendamento?.status;
    if (!status) return false;

    return status !== 'CONCLUIDO' && status !== 'CANCELADO' && status !== 'FALTA_COBRADA';
  });
}
