import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { ClockService } from '../../../../core/time/clock.service';
import { AuthService } from '../../../../core/auth/auth.service';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import {
  PatientActionTab,
  PacienteReagendarCancelarDialog,
} from '../../components/paciente-reagendar-cancelar-dialog/paciente-reagendar-cancelar-dialog';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { PacienteAgendarDialog } from '../../components/paciente-agendar-dialog/paciente-agendar-dialog';
import { AnamnesePanel } from '../../../consultas/components/anamnese-panel/anamnese-panel';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Message } from '@openng/optimus-ui/message';
import { DatePipe } from '@angular/common';
import { getFirstName, getGreetingByHour } from '../../../dashboard/utils/dashboard-utils';
import { RouterLink } from '@angular/router';

@Component({
  imports: [
    DatePipe,
    RouterLink,
    PacienteReagendarCancelarDialog,
    PacienteAgendarDialog,
    AnamnesePanel,
    Button,
    StatusBadge,
    Message,
  ],
  selector: 'app-meu-portal-page',
  styleUrl: './meu-portal.scss',
  templateUrl: './meu-portal.html',
})
export class MeuPortalPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = inject(ClockService);
  protected readonly authService = inject(AuthService);
  protected readonly portalService = inject(PortalPacienteService);

  protected readonly agendarDialogVisible = signal(false);
  protected readonly actionDialogVisible = signal(false);
  protected readonly actionDialogMode = signal<PatientActionTab>('REAGENDAR');
  protected readonly selectedAgendamento = signal<Agendamento | null>(null);
  protected readonly showAnamnese = signal(false);

  protected readonly greeting = computed(() => {
    const firstName = getFirstName(this.authService.currentUser()?.fullName);
    return `${getGreetingByHour(this.clock.now())}, ${firstName}`;
  });

  protected readonly canModifyNext = computed(() => {
    const status = this.portalService.proximaConsulta()?.status;
    return (
      status === 'AGENDADO' || status === 'CONFIRMADO' || status === 'REAGENDAMENTO_SOLICITADO'
    );
  });

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.portalService
      .loadPortalData()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected openAgendar(): void {
    this.agendarDialogVisible.set(true);
  }

  protected openAction(ag: Agendamento, mode: PatientActionTab): void {
    this.selectedAgendamento.set(ag);
    this.actionDialogMode.set(mode);
    this.actionDialogVisible.set(true);
  }

  protected toggleAnamnese(): void {
    this.showAnamnese.update((v) => !v);
  }
}
