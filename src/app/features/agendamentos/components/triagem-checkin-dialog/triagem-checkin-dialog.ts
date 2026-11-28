import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  model,
  output,
  signal,
} from '@angular/core';
import { TriagemDto } from '../../models/dtos/agendamento.dto';
import { form, required, FormField } from '@angular/forms/signals';
import { Agendamento, TRIAGEM_OPTIONS, TriagemNivel } from '../../models/agendamento.model';
import { MessageService } from '@openng/optimus-ui/api';
import { AgendamentosService } from '../../services/agendamentos.service';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Message } from '@openng/optimus-ui/message';
import { Dialog } from '@openng/optimus-ui/dialog';
import { DatePipe } from '@angular/common';

@Component({
  selector: 'app-triagem-checking-dialog',
  imports: [Button, FormField, StatusBadge, DatePipe, Message, Dialog],
  templateUrl: './triagem-checkin-dialog.html',
  styleUrl: '../agenda-dialog.scss',
})
export class TriagemCheckinDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly agendamentosService = inject(AgendamentosService);
  private readonly messageService = inject(MessageService);

  readonly visible = model<boolean>(false);
  readonly agendamento = input<Agendamento | null>(null);
  readonly updated = output<Agendamento>();

  protected readonly triagemOptions = TRIAGEM_OPTIONS;
  protected readonly isSubmitting = this.agendamentosService.isSubmitting;
  protected readonly submitError = signal<string | null>(null);

  protected readonly isInitialCheckin = computed(() => this.agendamento()?.status === 'AGENDADO');
  protected readonly dialogHeader = computed(() =>
    this.isInitialCheckin() ? 'Check-in e Triagem Rápida (Manchester)' : 'Atualizar Triagem Rápida',
  );

  protected readonly formModel = signal<TriagemDto>({
    classificacao_triagem: 'POUCO_URGENTE',
    notas_triagem: '',
  });

  protected readonly triagemForm = form(this.formModel, (path) => {
    required(path.classificacao_triagem, { message: 'Selecione a classificação de risco.' });
  });

  constructor() {
    effect(() => {
      if (!this.visible()) return;

      const current = this.agendamento();
      this.submitError.set(null);

      this.triagemForm().reset({
        classificacao_triagem: current?.classificacao_triagem ?? 'POUCO_URGENTE',
        notas_triagem: current?.notas_triagem ?? '',
      });
    });
  }

  protected selectNivel(nivel: TriagemNivel): void {
    this.formModel.update((prev) => ({ ...prev, classificacao_triagem: nivel }));
  }

  protected onClose(): void {
    this.visible.set(false);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const ag = this.agendamento();
    if (!ag || this.triagemForm().invalid()) return;

    const dto = this.formModel();
    const request$ = this.isInitialCheckin()
      ? this.agendamentosService.confirmarChegada(ag.id, dto)
      : this.agendamentosService.registrarTriagem(ag.id, dto);

    request$.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (result) => {
        this.messageService.add({
          severity: 'success',
          summary: this.isInitialCheckin() ? 'Check-in confirmado' : 'Triagem atualizada',
          detail: `${result.paciente?.nome_completo ?? 'Paciente'} encaminhado à fila clínica.`,
        });
        this.updated.emit(result);
        this.visible.set(false);
      },
      error: (err: unknown) => {
        this.submitError.set(
          err instanceof Error ? err.message : 'Não foi possível salvar os dados da triagem',
        );
      },
    });
  }
}
