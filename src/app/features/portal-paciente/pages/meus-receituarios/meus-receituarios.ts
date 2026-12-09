import { Component, computed, DestroyRef, inject, OnInit, signal } from '@angular/core';
import {
  canRequestReceituarioRenewal,
  getEffectiveReceituarioStatus,
  isReceituarioValidForUse,
  ReceituarioDetalhado,
  ReceituarioStatus,
} from '../../../consultas/models/receituario.model';
import { DatePipe } from '@angular/common';
import { ClockService } from '../../../../core/time/clock.service';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SolicitarReemissaoDialog } from '../../components/solicitar-reemissao-dialog/solicitar-reemissao-dialog';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Message } from '@openng/optimus-ui/message';
import { AuthService } from '../../../../core/auth/auth.service';
import { MessageService } from '@openng/optimus-ui/api';
import { PdfReportService } from '../../../../core/reports/pdf-report.service';
import {
  buildReceituarioFilename,
  buildReceituarioPdf,
} from '../../../consultas/reports/receituario-pdf.builder';

export type ReceituariosFilterTab = 'TODAS' | 'VALIDAS' | 'VENCIDAS' | 'PENDENTES';

interface ReceituarioViewItem {
  receituario: ReceituarioDetalhado;
  effectiveStatus: ReceituarioStatus;
  isValid: boolean;
  canRenew: boolean;
}

@Component({
  imports: [DatePipe, SolicitarReemissaoDialog, Button, StatusBadge, Message],
  selector: 'app-meus-receituarios-page',
  styleUrl: './meus-receituarios.scss',
  templateUrl: './meus-receituarios.html',
})
export class MeusReceituariosPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = inject(ClockService);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  protected readonly portalService = inject(PortalPacienteService);
  protected readonly pdfService = inject(PdfReportService);

  protected readonly activeFilter = signal<ReceituariosFilterTab>('TODAS');
  protected readonly renewalDialogVisible = signal(false);
  protected readonly selectedForRenewal = signal<ReceituarioDetalhado | null>(null);
  protected readonly exportingKey = signal<string | null>(null);

  protected readonly items = computed<ReceituarioViewItem[]>(() => {
    const now = this.clock.now();

    return this.portalService.receituariosDetalhados().map((receituario) => ({
      receituario,
      effectiveStatus: getEffectiveReceituarioStatus(receituario, now),
      isValid: isReceituarioValidForUse(receituario, now),
      canRenew: canRequestReceituarioRenewal(receituario, now),
    }));
  });

  protected readonly counts = computed(() => {
    const all = this.items();

    return {
      todas: all.length,
      validas: all.filter((i) => i.isValid).length,
      vencidas: all.filter((i) => i.effectiveStatus === 'VENCIDO').length,
      pendentes: all.filter((i) => i.effectiveStatus === 'REEMISSAO_SOLICITADA').length,
    };
  });

  protected readonly filteredItems = computed(() => {
    const filter = this.activeFilter();
    const all = this.items();

    switch (filter) {
      case 'VALIDAS':
        return all.filter((i) => i.isValid);
      case 'VENCIDAS':
        return all.filter((i) => i.effectiveStatus === 'VENCIDO');
      case 'PENDENTES':
        return all.filter((i) => i.effectiveStatus === 'REEMISSAO_SOLICITADA');
      default:
        return all;
    }
  });

  protected async onExportReceituario(
    rec: ReceituarioDetalhado,
    action: 'OPEN' | 'DOWNLOAD',
  ): Promise<void> {
    const user = this.authService.currentUser();
    const pacienteNome = user?.fullName ?? 'Paciente';
    const key = `${rec.id}:${action}`;

    this.exportingKey.set(key);
    try {
      const now = this.clock.now();
      const doc = buildReceituarioPdf({
        receituario: rec,
        pacienteNome,
        pacienteDocumento: user?.document ?? null,
        diagnosticoResumo: rec.consulta?.diagnostico
          ? rec.consulta.cid_codigo
            ? `[${rec.consulta.cid_codigo}] ${rec.consulta.diagnostico}`
            : rec.consulta.diagnostico
          : null,
        geradoEm: now,
      });

      if (action === 'OPEN') await this.pdfService.openPdf(doc);
      else
        await this.pdfService.downloadPdf(
          doc,
          buildReceituarioFilename(pacienteNome, rec.emitido_em, now),
        );
    } catch (err: unknown) {
      this.messageService.add({
        severity: 'error',
        summary: 'Não foi possível gerar o PDF.',
        detail: err instanceof Error ? err.message : 'Tente novamente em instantes.',
      });
    } finally {
      this.exportingKey.set(null);
    }
  }

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.portalService
      .loadMeusReceituarios()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });
  }

  protected openRenewalDialog(rec: ReceituarioDetalhado): void {
    this.selectedForRenewal.set(rec);
    this.renewalDialogVisible.set(true);
  }
}
