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
  untracked,
  viewChild,
} from '@angular/core';
import { AgendamentosService } from '../../services/agendamentos.service';
import { MessageService } from '@openng/optimus-ui/api';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { Paciente } from '../../../pacientes/models/paciente.model';
import {
  buildSlotRange,
  generateDaySlots,
  getNextBusinessDay,
  isActiveSlotStatus,
  isWeekend,
  normalizeLocalDate,
  parseLocalDateKey,
  toLocalDateKey,
  validateAppointmentSlot,
} from '../../utils/agenda-rules';
import { form, required, validate, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { Dialog } from '@openng/optimus-ui/dialog';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { ClockService } from '../../../../core/time/clock.service';

interface AgendamentoFormModel {
  paciente_id: string;
  medico_id: string;
  data: string;
  hora_inicio: string;
  observacoes: string;
}

@Component({
  selector: 'app-agendamento-form-dialog',
  imports: [Button, FormField, Message, Dialog, DatePicker],
  templateUrl: './agendamento-form-dialog.html',
})
export class AgendamentoFormDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly agendamentosService = inject(AgendamentosService);
  private readonly messageService = inject(MessageService);
  private readonly clock = inject(ClockService);

  private readonly datePickerRef = viewChild(DatePicker);
  private lastSyncedPicker: DatePicker | undefined;
  private lastSyncedDateKey: string | null = null;

  readonly visible = model<boolean>(false);
  readonly medicos = input.required<MedicoResumo[]>();
  readonly pacientes = input.required<Paciente[]>();
  readonly agendamentos = input.required<Agendamento[]>();
  readonly preselectedMedicoId = input<string | null>(null);
  readonly preselectedDateKey = input<string | null>(null);
  readonly preselectedTime = input<string | null>(null);
  readonly created = output<Agendamento>();

  protected readonly isSubmitting = this.agendamentosService.isSubmitting;
  protected readonly submitError = signal<string | null>(null);
  protected readonly disabledWeekDays = [0, 6];
  protected readonly minDate = computed(() => normalizeLocalDate(this.clock.now()));
  protected readonly selectedDateKey = computed(() => this.formModel().data);

  protected readonly pacientesAtivos = computed(() => this.pacientes().filter((pac) => pac.ativo));

  protected readonly formModel = signal<AgendamentoFormModel>({
    paciente_id: '',
    medico_id: '',
    data: toLocalDateKey(getNextBusinessDay()),
    hora_inicio: '',
    observacoes: '',
  });

  protected readonly slotsDoDia = computed(() => {
    const { data, medico_id } = this.formModel();

    if (!data) return [];

    return generateDaySlots(parseLocalDateKey(data), this.agendamentos(), medico_id || null);
  });

  protected readonly agendamentoForm = form(this.formModel, (path) => {
    required(path.paciente_id, { message: 'Selecione o paciente.' });
    required(path.medico_id, { message: 'Selecione o médico responsável.' });

    required(path.data, { message: 'Informe a data da consulta.' });
    validate(path.data, ({ value }) => {
      const dateStr = value().trim();
      if (!dateStr) return undefined;
      if (isWeekend(parseLocalDateKey(dateStr))) {
        return {
          kind: 'weekend',
          message: 'Não há atendimento aos sábados e domingos. Selecione um dia útil.',
        };
      }
      return undefined;
    });

    required(path.hora_inicio, { message: 'Selecione um horário disponível.' });
    validate(path.hora_inicio, ({ value }) => {
      const hora = value().trim();
      const { data, medico_id } = this.formModel();
      if (!hora || !data) return undefined;

      const { start } = buildSlotRange(parseLocalDateKey(data), hora);
      const ruleCheck = validateAppointmentSlot(start);
      if (!ruleCheck.valid) {
        return { kind: 'slotRule', message: ruleCheck.reason };
      }

      if (medico_id) {
        const conflict = this.agendamentos().some(
          (ag) =>
            ag.medico_id === medico_id &&
            isActiveSlotStatus(ag.status) &&
            new Date(ag.data_hora_inicio).getTime() === start.getTime(),
        );
        if (conflict) {
          return {
            kind: 'conflict',
            message: 'Este horário já está ocupado para o médico selecionado.',
          };
        }
      }

      return undefined;
    });
  });

  constructor() {
    effect(() => {
      if (!this.visible()) return;

      const medicoId = this.preselectedMedicoId() ?? this.medicos()[0]?.id ?? '';
      const dateKey = this.preselectedDateKey() ?? toLocalDateKey(getNextBusinessDay());
      const time = this.preselectedTime() ?? '';

      untracked(() => {
        this.submitError.set(null);
        this.agendamentoForm().reset({
          paciente_id: '',
          medico_id: medicoId,
          data: dateKey,
          hora_inicio: time,
          observacoes: '',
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

  protected onClose(): void {
    this.visible.set(false);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    if (this.agendamentoForm().invalid()) {
      this.agendamentoForm.paciente_id().markAsTouched();
      this.agendamentoForm.medico_id().markAsTouched();
      this.agendamentoForm.data().markAsTouched();
      this.agendamentoForm.hora_inicio().markAsTouched();
      return;
    }

    const { paciente_id, medico_id, data, hora_inicio, observacoes } = this.formModel();
    const { start, end } = buildSlotRange(parseLocalDateKey(data), hora_inicio);

    this.agendamentosService
      .agendar({
        paciente_id,
        medico_id,
        data_hora_inicio: start.toISOString(),
        data_hora_fim: end.toISOString(),
        observacoes,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Consulta agendada',
            detail: `${created.paciente?.nome_completo ?? 'Paciente'} • ${hora_inicio}`,
          });
          this.created.emit(created);
          this.visible.set(false);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error
              ? err.message
              : 'Não foi possível concluir o agendamento. Verifique se o horário continua livre',
          );
        },
      });
  }

  protected onDateSelect(date: Date): void {
    const nextDateKey = toLocalDateKey(normalizeLocalDate(date));
    this.lastSyncedDateKey = nextDateKey;
    this.formModel.update((prev) => ({
      ...prev,
      data: nextDateKey,
      hora_inicio: prev.data === nextDateKey ? prev.hora_inicio : '',
    }));
    this.agendamentoForm.data().markAsTouched();
  }

  protected onDateBlur(): void {
    this.agendamentoForm.data().markAsTouched();
  }
}
