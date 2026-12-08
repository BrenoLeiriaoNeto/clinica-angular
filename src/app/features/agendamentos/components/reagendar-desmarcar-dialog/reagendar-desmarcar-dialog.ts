import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  model,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  buildSlotRange,
  generateDaySlots,
  getNextBusinessDay,
  isActiveSlotStatus,
  isAppointmentOverdue,
  isWeekend,
  normalizeLocalDate,
  OVERDUE_NO_SHOW_DEFAULT_REASON,
  parseLocalDateKey,
  toLocalDateKey,
  toLocalTimeKey,
  validateAppointmentSlot,
  willChargeCancellationFee,
} from '../../utils/agenda-rules';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { MessageService } from '@openng/optimus-ui/api';
import { AgendamentosService } from '../../services/agendamentos.service';
import { form, required, validate, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Dialog } from '@openng/optimus-ui/dialog';
import { DatePipe } from '@angular/common';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { ClockService } from '../../../../core/time/clock.service';

export type AlteracaoAgendaMode = 'REAGENDAR' | 'DESMARCAR';

interface ReagendarFormModel {
  medico_id: string;
  data: string;
  hora_inicio: string;
  motivo_alteracao: string;
}

interface DesmarcarFormModel {
  motivo_alteracao: string;
}

@Component({
  selector: 'app-reagendar-desmarcar-dialog',
  templateUrl: './reagendar-desmarcar-dialog.html',
  imports: [Button, FormField, Message, DatePipe, StatusBadge, Dialog, DatePicker],
})
export class ReagendarDesmarcarDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly agendamentosService = inject(AgendamentosService);
  private readonly messageService = inject(MessageService);
  private readonly clock = inject(ClockService);

  private readonly datePickerRef = viewChild(DatePicker);
  private lastSyncedPicker: DatePicker | undefined;
  private lastSyncedDateKey: string | null = null;

  readonly visible = model<boolean>(false);
  readonly agendamento = input<Agendamento | null>(null);
  readonly initialMode = input<AlteracaoAgendaMode>('REAGENDAR');
  readonly medicos = input.required<MedicoResumo[]>();
  readonly agendamentos = input.required<Agendamento[]>();
  readonly updated = output<Agendamento>();

  protected readonly isSubmitting = this.agendamentosService.isSubmitting;
  protected readonly submitError = signal<string | null>(null);
  protected readonly minDate = computed(() => normalizeLocalDate(this.clock.now()));
  protected readonly disabledWeekDays = [0, 6];
  protected readonly selectedDateKey = computed(() => this.reagendarModel().data);

  protected readonly mode = linkedSignal<
    { visible: boolean; initial: AlteracaoAgendaMode },
    AlteracaoAgendaMode
  >({
    source: () => ({ visible: this.visible(), initial: this.initialMode() }),
    computation: (src) => src.initial,
  });

  protected readonly willChargeFee = computed(() => {
    const ag = this.agendamento();

    return ag ? willChargeCancellationFee(ag.data_hora_inicio, this.clock.now()) : false;
  });

  protected readonly reagendarModel = signal<ReagendarFormModel>({
    medico_id: '',
    data: toLocalDateKey(getNextBusinessDay()),
    hora_inicio: '',
    motivo_alteracao: '',
  });

  protected readonly desmarcarModel = signal<DesmarcarFormModel>({
    motivo_alteracao: '',
  });

  protected readonly slotsDisponiveis = computed(() => {
    const { data, medico_id } = this.reagendarModel();
    const currentId = this.agendamento()?.id;
    if (!data) return [];

    const others = this.agendamentos().filter((ag) => ag.id !== currentId);

    return generateDaySlots(parseLocalDateKey(data), others, medico_id || null);
  });

  protected readonly reagendarForm = form(this.reagendarModel, (path) => {
    required(path.medico_id, { message: 'Selecione o médico.' });
    required(path.data, { message: 'Selecione a nova data.' });
    validate(path.data, ({ value }) => {
      const val = value().trim();
      if (val && isWeekend(parseLocalDateKey(val))) {
        return { kind: 'weekend', message: 'Sem atendimento aos finais de semana.' };
      }
      return undefined;
    });

    required(path.hora_inicio, { message: 'Selecione o novo horário.' });
    validate(path.hora_inicio, ({ value }) => {
      const hora = value().trim();
      const { data, medico_id } = this.reagendarModel();
      const currentId = this.agendamento()?.id;
      if (!hora || !data) return undefined;

      const { start } = buildSlotRange(parseLocalDateKey(data), hora);
      const ruleCheck = validateAppointmentSlot(start);
      if (!ruleCheck.valid) {
        return { kind: 'slotRule', message: ruleCheck.reason };
      }

      if (medico_id) {
        const conflict = this.agendamentos().some(
          (ag) =>
            ag.id !== currentId &&
            ag.medico_id === medico_id &&
            isActiveSlotStatus(ag.status) &&
            new Date(ag.data_hora_inicio).getTime() === start.getTime(),
        );
        if (conflict) {
          return { kind: 'conflict', message: 'Horário já ocupado para este médico.' };
        }
      }
      return undefined;
    });
  });

  protected readonly desmarcarForm = form(this.desmarcarModel, (path) => {
    required(path.motivo_alteracao, { message: 'Informe o motivo do cancelamento.' });
  });

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      const ag = this.agendamento();

      untracked(() => {
        this.submitError.set(null);
        if (!ag) return;

        const suggested = ag.horario_sugerido_paciente
          ? new Date(ag.horario_sugerido_paciente)
          : null;
        const suggestedValid = suggested !== null && !Number.isNaN(suggested.getTime());

        this.reagendarForm().reset({
          medico_id: ag.medico_id,
          data: suggestedValid ? toLocalDateKey(suggested) : toLocalDateKey(getNextBusinessDay()),
          hora_inicio: suggestedValid ? toLocalTimeKey(suggested) : '',
          motivo_alteracao: ag.motivo_alteracao ?? '',
        });

        const defaultCancelReason =
          ag.motivo_alteracao?.trim() ||
          (isAppointmentOverdue(ag) ? OVERDUE_NO_SHOW_DEFAULT_REASON : '');

        this.desmarcarForm().reset({
          motivo_alteracao: defaultCancelReason,
        });
      });
    });

    effect(() => {
      const picker = this.datePickerRef();
      const dateKey = this.selectedDateKey();

      if (!picker) {
        this.lastSyncedPicker = undefined;
        this.lastSyncedDateKey = null;
        return;
      }

      if (picker === this.lastSyncedPicker && dateKey === this.lastSyncedDateKey) {
        return;
      }

      this.lastSyncedPicker = picker;
      this.lastSyncedDateKey = dateKey;

      untracked(() => {
        picker.writeValue(dateKey ? parseLocalDateKey(dateKey) : null);
      });
    });
  }

  protected switchMode(nextMode: AlteracaoAgendaMode): void {
    this.submitError.set(null);
    this.mode.set(nextMode);
  }

  protected onClose(): void {
    this.visible.set(false);
  }

  protected onSubmitReagendar(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const ag = this.agendamento();
    if (!ag) return;

    if (this.reagendarForm().invalid()) {
      this.reagendarForm.medico_id().markAsTouched();
      this.reagendarForm.data().markAsTouched();
      this.reagendarForm.hora_inicio().markAsTouched();
      return;
    }

    const { medico_id, data, hora_inicio, motivo_alteracao } = this.reagendarModel();
    const { start, end } = buildSlotRange(parseLocalDateKey(data), hora_inicio);

    this.agendamentosService
      .reagendar(ag.id, {
        medico_id,
        data_hora_inicio: start.toISOString(),
        data_hora_fim: end.toISOString(),
        motivo_alteracao,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Consulta reagendada',
            detail: `Novo horário confirmado para ${hora_inicio}.`,
          });
          this.updated.emit(result);
          this.visible.set(false);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível reagendar esta consulta.',
          );
        },
      });
  }

  protected onSubmitDesmarcar(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const ag = this.agendamento();
    if (!ag) return;

    if (this.desmarcarForm().invalid()) {
      this.desmarcarForm.motivo_alteracao().markAsTouched();
      return;
    }

    const { motivo_alteracao } = this.desmarcarModel();

    this.agendamentosService
      .desmarcar(ag, motivo_alteracao)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (result) => {
          this.messageService.add({
            severity: result.cobrar_taxa_cancelamento ? 'warn' : 'success',
            summary: result.cobrar_taxa_cancelamento
              ? 'Desmarcação registrada como Falta Cobrada'
              : 'Consulta cancelada',
            detail: result.cobrar_taxa_cancelamento
              ? 'Cancelamento com menos de 2h de antecedência gera cobrança da consulta.'
              : 'Horário liberado novamente na agenda médica.',
          });
          this.updated.emit(result);
          this.visible.set(false);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível cancelar esta consulta.',
          );
        },
      });
  }

  protected onDateSelect(date: Date): void {
    const nextDateKey = toLocalDateKey(normalizeLocalDate(date));
    this.lastSyncedDateKey = nextDateKey;
    this.reagendarModel.update((prev) => ({
      ...prev,
      data: nextDateKey,
      hora_inicio: prev.data === nextDateKey ? prev.hora_inicio : '',
    }));
    this.reagendarForm.data().markAsTouched();
  }

  protected onDateBlur(): void {
    this.reagendarForm.data().markAsTouched();
  }
}
