import { Component, computed, input, output } from '@angular/core';
import { Agendamento, AgendaSlot, getTriagemMeta } from '../../models/agendamento.model';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';

@Component({
  selector: 'app-agenda-slot-card',
  imports: [Button, StatusBadge],
  templateUrl: './agenda-slot-card.html',
  styleUrl: './agenda-slot-card.scss',
})
export class AgendaSlotCard {
  readonly slot = input.required<AgendaSlot>();
  readonly canManage = input<boolean>(false);

  readonly schedule = output<string>();
  readonly triage = output<Agendamento>();
  readonly reschedule = output<Agendamento>();
  readonly cancelAppointment = output<Agendamento>();

  protected readonly triagemMeta = computed(() =>
    getTriagemMeta(this.slot().agendamento?.classificacao_triagem),
  );

  protected readonly canEdit = computed(() => {
    const status = this.slot().agendamento?.status;
    if (!status) return false;

    return status !== 'CONCLUIDO' && status !== 'CANCELADO' && status !== 'FALTA_COBRADA';
  });
}
