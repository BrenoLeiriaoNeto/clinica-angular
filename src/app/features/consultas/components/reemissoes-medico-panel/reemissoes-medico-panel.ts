import { DatePipe } from '@angular/common';
import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { MessageService } from '@openng/optimus-ui/api';
import { ReceituariosService } from '../../services/receituarios.service';
import { RECEITUARIO_VALIDADE_OPTIONS, ReceituarioDetalhado } from '../../models/receituario.model';
import { form, maxLength, minLength, required, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { Dialog } from '@openng/optimus-ui/dialog';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';

type DecisionAction = 'APROVAR' | 'RECUSAR';

interface DecisionFormModel {
  justificativa: string;
}

@Component({
  imports: [DatePipe, Button, FormField, Message, Dialog, StatusBadge],
  selector: 'app-reemissoes-medico-panel',
  styleUrl: './reemissoes-medico-panel.scss',
  templateUrl: './reemissoes-medico-panel.html',
})
export class ReemissoesMedicoPanel {
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  protected readonly receituariosService = inject(ReceituariosService);

  readonly resolved = output<void>();

  protected readonly validadeOptions = RECEITUARIO_VALIDADE_OPTIONS;
  protected readonly dialogVisible = signal(false);
  protected readonly decisionAction = signal<DecisionAction>('APROVAR');
  protected readonly selectedReceituario = signal<ReceituarioDetalhado | null>(null);
  protected readonly validadeDias = signal<number>(30);
  protected readonly submitError = signal<string | null>(null);

  protected readonly formModel = signal<DecisionFormModel>({ justificativa: '' });

  protected readonly decisionForm = form(this.formModel, (path) => {
    required(path.justificativa, { message: 'Informe a justificativa clínica da decisão.' });
    minLength(path.justificativa, 5, { message: 'Mínimo de 5 caracteres.' });
    maxLength(path.justificativa, 500, { message: 'Limite de 500 caracteres.' });
  });

  protected openDecision(rec: ReceituarioDetalhado, action: DecisionAction): void {
    this.selectedReceituario.set(rec);
    this.decisionAction.set(action);
    this.validadeDias.set(30);
    this.submitError.set(null);
    this.decisionForm().reset({
      justificativa:
        action === 'APROVAR'
          ? 'Reemissão autorizada para continuidade do tratamento em curso.'
          : '',
    });
    this.dialogVisible.set(true);
  }

  protected onValidadeChange(event: Event): void {
    const days = Number((event.target as HTMLSelectElement).value);
    if (!Number.isNaN(days)) this.validadeDias.set(days);
  }

  protected onSubmitDecision(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const rec = this.selectedReceituario();
    if (!rec) return;

    this.decisionForm.justificativa().markAsTouched();
    if (this.decisionForm().invalid()) return;

    const aprovar = this.decisionAction() === 'APROVAR';

    this.receituariosService
      .responderReemissao(rec.id, aprovar, this.formModel().justificativa, this.validadeDias())
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.dialogVisible.set(false);
          this.messageService.add({
            severity: aprovar ? 'success' : 'error',
            summary: aprovar ? 'Receituário aprovado' : 'Solicitação recusada',
            detail: aprovar
              ? `Nova validade de ${this.validadeDias()} dias liberada no portal do paciente.`
              : 'O paciente poderá visualizar sua justificativa no portal.',
          });
          this.resolved.emit();
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível concluir a análise.',
          );
        },
      });
  }
}
