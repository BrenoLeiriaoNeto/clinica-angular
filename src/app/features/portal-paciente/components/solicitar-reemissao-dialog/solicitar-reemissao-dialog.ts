import { DatePipe } from '@angular/common';
import {
  Component,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
  untracked,
} from '@angular/core';
import { MessageService } from '@openng/optimus-ui/api';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import { ReceituarioDetalhado } from '../../../consultas/models/receituario.model';
import { form, maxLength, minLength, required, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { Dialog } from '@openng/optimus-ui/dialog';

interface ReemissaoFormModel {
  motivo: string;
}

@Component({
  imports: [DatePipe, Button, FormField, Message, Dialog],
  selector: 'app-solicitar-reemissao-dialog',
  styleUrl: './solicitar-reemissao-dialog.scss',
  templateUrl: './solicitar-reemissao-dialog.html',
})
export class SolicitarReemissaoDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  protected readonly portalService = inject(PortalPacienteService);

  readonly visible = model(false);
  readonly receituario = input<ReceituarioDetalhado | null>(null);
  readonly requested = output<ReceituarioDetalhado>();

  protected readonly submitError = signal<string | null>(null);
  protected readonly formModel = signal<ReemissaoFormModel>({ motivo: '' });

  protected readonly reemissaoForm = form(this.formModel, (path) => {
    required(path.motivo, { message: 'Descreva o motivo da solicitação de reemissão.' });
    minLength(path.motivo, 10, {
      message: 'Escreve ao menos 10 caracteres para ajudar o médico na compreensão do seu pedido.',
    });
    maxLength(path.motivo, 500, { message: 'Limite de 500 caracteres.' });
  });

  constructor() {
    effect(() => {
      if (!this.visible()) return;

      untracked(() => {
        this.submitError.set(null);
        this.reemissaoForm().reset({ motivo: '' });
      });
    });
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const rec = this.receituario();
    if (!rec) return;

    this.reemissaoForm.motivo().markAsTouched();
    if (this.reemissaoForm().invalid()) return;

    this.portalService
      .solicitarReemissãoReceituario(rec.id, this.formModel().motivo)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Solicitação enviada',
            detail: 'Seu médico receberá o pedido de reemissão para avaliação clínica.',
          });
          this.visible.set(false);
          this.requested.emit(updated);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível enviar a solicitação',
          );
        },
      });
  }
}
