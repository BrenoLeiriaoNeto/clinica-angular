import { Component, computed, input } from '@angular/core';
import { DoctorOccupancySummary } from '../../utils/dashboard-utils';
import { RouterLink } from '@angular/router';
import { DatePipe } from '@angular/common';

@Component({
  imports: [DatePipe, RouterLink],
  selector: 'app-doctor-occupancy-card',
  styleUrl: './doctor-occupancy-card.scss',
  templateUrl: './doctor-occupancy-card.html',
})
export class DoctorOccupancyCard {
  readonly summary = input.required<DoctorOccupancySummary>();

  protected readonly isBusyNow = computed(() => this.summary().emAtendimento !== null);

  protected readonly progressAriaLabel = computed(() => {
    const s = this.summary();

    return `Ocupação da agenda de ${s.medico.nome_completo}: ${s.ocupados} de ${s.totalSlots} horários (${s.ocupacaoPercent}%)`;
  });
}
