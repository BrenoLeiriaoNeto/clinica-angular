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
  protected readonly portalService = inject(PortalPacienteService);

  protected readonly activeFilter = signal<ReceituariosFilterTab>('TODAS');
  protected readonly renewalDialogVisible = signal(false);
  protected readonly selectedForRenewal = signal<ReceituarioDetalhado | null>(null);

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
