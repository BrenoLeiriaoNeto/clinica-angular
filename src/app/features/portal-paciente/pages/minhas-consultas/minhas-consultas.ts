import { Component, DestroyRef, inject, OnInit, signal } from '@angular/core';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import {
  PatientActionTab,
  PacienteReagendarCancelarDialog,
} from '../../components/paciente-reagendar-cancelar-dialog/paciente-reagendar-cancelar-dialog';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { PacienteAgendarDialog } from '../../components/paciente-agendar-dialog/paciente-agendar-dialog';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';

type ConsultasTab = 'PROXIMAS' | 'HISTORICO';

@Component({
  imports: [
    DatePipe,
    PacienteReagendarCancelarDialog,
    PacienteAgendarDialog,
    StatusBadge,
    Button,
    Message,
  ],
  selector: 'app-minhas-consultas-page',
  styleUrl: './minhas-consultas.scss',
  templateUrl: './minhas-consultas.html',
})
export class MinhasConsultasPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  protected readonly portalService = inject(PortalPacienteService);

  protected readonly activeTab = signal<ConsultasTab>('PROXIMAS');
  protected readonly agendarDialogVisible = signal(false);
  protected readonly actionDialogVisible = signal(false);
  protected readonly actionDialogMode = signal<PatientActionTab>('REAGENDAR');
  protected readonly selectedAgendamento = signal<Agendamento | null>(null);

  ngOnInit(): void {
    this.portalService
      .loadPortalData()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected canModify(ag: Agendamento): boolean {
    return (
      ag.status === 'AGENDADO' ||
      ag.status === 'CONFIRMADO' ||
      ag.status === 'REAGENDAMENTO_SOLICITADO'
    );
  }

  protected openAction(ag: Agendamento, mode: PatientActionTab): void {
    this.selectedAgendamento.set(ag);
    this.actionDialogMode.set(mode);
    this.actionDialogVisible.set(true);
  }
}
