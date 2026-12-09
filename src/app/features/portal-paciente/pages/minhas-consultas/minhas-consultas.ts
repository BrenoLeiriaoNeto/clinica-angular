import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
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
import { AuthService } from '../../../../core/auth/auth.service';
import { ClockService } from '../../../../core/time/clock.service';
import { MessageService } from '@openng/optimus-ui/api';
import { PdfReportService } from '../../../../core/reports/pdf-report.service';
import {
  buildDiagnosticoFilename,
  buildDiagnosticoPdf,
} from '../../../consultas/reports/diagnostico-pdf.builder';
import { PortalConsultaHistoricoItem } from '../../models/portal-paciente.model';
import { AnamneseService } from '../../../consultas/services/anamnese.service';
import { firstValueFrom } from 'rxjs';
import { Anamnese } from '../../../consultas/models/anamnese.model';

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
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);
  private readonly messageService = inject(MessageService);
  private readonly anamneseService = inject(AnamneseService);
  protected readonly pdfService = inject(PdfReportService);
  protected readonly portalService = inject(PortalPacienteService);

  protected readonly activeTab = signal<ConsultasTab>('PROXIMAS');
  protected readonly agendarDialogVisible = signal(false);
  protected readonly actionDialogVisible = signal(false);
  protected readonly actionDialogMode = signal<PatientActionTab>('REAGENDAR');
  protected readonly selectedAgendamento = signal<Agendamento | null>(null);
  protected readonly exportingKey = signal<string | null>(null);

  protected readonly isExporting = computed(
    () => this.exportingKey() !== null || this.pdfService.isGenerating(),
  );

  protected async onExportDiagnostico(
    item: PortalConsultaHistoricoItem,
    action: 'OPEN' | 'DOWNLOAD',
  ): Promise<void> {
    if (!item.consulta || this.isExporting()) return;

    const user = this.authService.currentUser();
    const pacienteNome = user?.fullName ?? 'Paciente';
    const key = `${item.consulta.id}:${action}`;

    this.exportingKey.set(key);
    try {
      let anamnese: Anamnese | null = null;
      if (user?.id) {
        if (this.anamneseService.loadedPacienteId() === user.id) {
          anamnese = this.anamneseService.currentAnamnese();
        } else {
          try {
            anamnese = await firstValueFrom(this.anamneseService.loadByPacienteId(user.id));
          } catch {
            anamnese = null;
          }
        }
      }

      const now = this.clock.now();
      const doc = buildDiagnosticoPdf({
        consulta: item.consulta,
        pacienteNome,
        pacienteDocumento: user?.document ?? null,
        medicoNome: item.agendamento.medico?.nome_completo ?? null,
        medicoCrm: item.agendamento.medico?.documento ?? null,
        medicoEspecialidade: item.agendamento.medico?.especialidade ?? null,
        dataAtendimento: item.agendamento.data_hora_inicio,
        anamnese,
        geradoEm: now,
      });

      if (action === 'OPEN') {
        await this.pdfService.openPdf(doc);
      } else {
        await this.pdfService.downloadPdf(
          doc,
          buildDiagnosticoFilename(
            pacienteNome,
            item.consulta.finalizada_em ?? item.agendamento.data_hora_inicio,
            now,
          ),
        );
      }
    } catch (err: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Não foi possível gerar o laudo',
        detail: err instanceof Error ? err.message : 'Tente novamente em instantes.',
      });
    } finally {
      this.exportingKey.set(null);
    }
  }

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
