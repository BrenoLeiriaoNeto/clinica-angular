import { Component, computed, inject, input, output } from '@angular/core';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento, getTriagemMeta } from '../../../agendamentos/models/agendamento.model';
import { formatPatientAge } from '../../models/consulta.model';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { DatePipe } from '@angular/common';

@Component({
  imports: [DatePipe, Button, StatusBadge],
  selector: 'app-patient-context-banner',
  styleUrl: './patient-context-banner.scss',
  templateUrl: './patient-context-banner.html',
})
export class PatientContextBanner {
  private readonly clock = inject(ClockService);

  readonly agendamento = input.required<Agendamento>();
  readonly tipoSanguineo = input<string | null>(null);
  readonly alergias = input<string | null>(null);
  readonly isStarting = input(false);

  readonly startConsultation = output<Agendamento>();

  protected readonly patientName = computed(
    () => this.agendamento().paciente?.nome_completo ?? 'Paciente',
  );

  protected readonly patientAge = computed(() =>
    formatPatientAge(this.agendamento().paciente?.data_nascimento, this.clock.now()),
  );

  protected readonly triagemMeta = computed(() =>
    getTriagemMeta(this.agendamento().classificacao_triagem),
  );
}
