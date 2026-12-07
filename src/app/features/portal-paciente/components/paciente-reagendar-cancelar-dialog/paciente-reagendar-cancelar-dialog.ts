import { DatePipe } from '@angular/common';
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
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { form, FormField, maxLength, minLength, required } from '@angular/forms/signals';
import { MessageService } from '@openng/optimus-ui/api';
import { Button } from '@openng/optimus-ui/button';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import { Dialog } from '@openng/optimus-ui/dialog';
import { Message } from '@openng/optimus-ui/message';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import {
  getNextBusinessDay,
  normalizeLocalDate,
  parseLocalDateKey,
  toLocalDateKey,
  willChargeCancellationFee,
} from '../../../agendamentos/utils/agenda-rules';
import {
  HorarioOcupadoSlot,
  PacienteCancelarFormModel,
  PacienteReagendarFormModel,
} from '../../models/portal-paciente.model';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import { buildAvailablePatientSlots } from '../../utils/portal-slots';

export type PatientActionTab = 'REAGENDAR' | 'DESMARCAR';

@Component({
  selector: 'app-paciente-reagendar-cancelar-dialog',
  imports: [DatePipe, FormField, Button, DatePicker, Dialog, Message],
  templateUrl: './paciente-reagendar-cancelar-dialog.html',
  styleUrl: './paciente-reagendar-cancelar-dialog.scss',
})
export class PacienteReagendarCancelarDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = inject(ClockService);
  private readonly messageService = inject(MessageService);
  protected readonly portalService = inject(PortalPacienteService);

  private readonly datePickerRef = viewChild(DatePicker);
  private lastSyncedPicker: DatePicker | undefined;
  private lastSyncedDateKey: string | null = null;

  readonly visible = model(false);
  readonly mode = model<PatientActionTab>('REAGENDAR');
  readonly agendamento = input<Agendamento | null>(null);
  readonly updated = output<Agendamento>();

  protected readonly disabledWeekDays = [0, 6];
  protected readonly ocupados = signal<HorarioOcupadoSlot[]>([]);
  protected readonly isLoadingSlots = signal(false);
  protected readonly submitError = signal<string | null>(null);
  protected readonly slotsError = signal<string | null>(null);

  protected readonly reagendarModel = signal<PacienteReagendarFormModel>({
    data: toLocalDateKey(getNextBusinessDay()),
    hora_inicio: '',
    motivo_alteracao: '',
  });

  protected readonly cancelarModel = signal<PacienteCancelarFormModel>({
    motivo_alteracao: '',
  });

  protected readonly reagendarForm = form(this.reagendarModel, (path) => {
    required(path.data, { message: 'Selecione uma nova data útil.' });
    required(path.hora_inicio, { message: 'Escolha um horário livre sugerido.' });

    required(path.motivo_alteracao, { message: 'Informe o motivo da solicitação.' });
    minLength(path.motivo_alteracao, 5, { message: 'Mínimo de 5 caracteres.' });
    maxLength(path.motivo_alteracao, 400, { message: 'Limite de 400 caracteres.' });
  });

  protected readonly cancelarForm = form(this.cancelarModel, (path) => {
    required(path.motivo_alteracao, { message: 'Informe o motivo do cancelamento.' });
    minLength(path.motivo_alteracao, 5, { message: 'Mínimo de 5 caracteres.' });
    maxLength(path.motivo_alteracao, 400, { message: 'Limite de 400 caracteres.' });
  });

  protected readonly minDate = computed(() => normalizeLocalDate(this.clock.now()));

  protected readonly selectedDateKey = computed(() => this.reagendarModel().data);

  protected readonly willChargeFee = computed(() => {
    const ag = this.agendamento();
    if (!ag) return false;
    return willChargeCancellationFee(ag.data_hora_inicio, this.clock.now());
  });

  protected readonly availableSlots = computed(() =>
    buildAvailablePatientSlots(this.selectedDateKey(), this.ocupados(), this.clock.now()),
  );

  constructor() {
    effect(() => {
      if (!this.visible()) return;
      const defaultDate = toLocalDateKey(getNextBusinessDay(this.clock.now()));

      untracked(() => {
        this.submitError.set(null);
        this.slotsError.set(null);
        this.reagendarForm().reset({
          data: defaultDate,
          hora_inicio: '',
          motivo_alteracao: '',
        });
        this.cancelarForm().reset({
          motivo_alteracao: '',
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

    effect((onCleanup) => {
      if (!this.visible() || this.mode() !== 'REAGENDAR') return;
      const medicoId = this.agendamento()?.medico_id;
      const dateKey = this.selectedDateKey();

      untracked(() => {
        this.slotsError.set(null);
        if (!medicoId || !dateKey) {
          this.ocupados.set([]);
          return;
        }

        this.isLoadingSlots.set(true);
        const sub = this.portalService.loadHorariosOcupados(medicoId, dateKey).subscribe({
          next: (rows) => {
            this.ocupados.set(rows);
            this.isLoadingSlots.set(false);
          },
          error: () => {
            this.ocupados.set([]);
            this.isLoadingSlots.set(false);
            this.slotsError.set('Não foi possível consultar os horários disponíveis.');
          },
        });

        onCleanup(() => {
          sub.unsubscribe();
          this.isLoadingSlots.set(false);
        });
      });
    });
  }

  protected switchMode(nextMode: PatientActionTab): void {
    this.mode.set(nextMode);
    this.submitError.set(null);
    this.slotsError.set(null);
  }

  protected onDateSelect(date: Date): void {
    const nextKey = toLocalDateKey(normalizeLocalDate(date));
    this.lastSyncedDateKey = nextKey;
    this.reagendarModel.update((prev) => ({
      ...prev,
      data: nextKey,
      hora_inicio: prev.data === nextKey ? prev.hora_inicio : '',
    }));
    this.reagendarForm.data().markAsTouched();
  }

  protected selectTime(horaInicio: string): void {
    this.reagendarModel.update((prev) => ({ ...prev, hora_inicio: horaInicio }));
    this.reagendarForm.hora_inicio().markAsTouched();
  }

  protected onSubmitReagendar(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const ag = this.agendamento();
    if (!ag) return;

    this.reagendarForm.data().markAsTouched();
    this.reagendarForm.hora_inicio().markAsTouched();
    this.reagendarForm.motivo_alteracao().markAsTouched();

    if (this.reagendarForm().invalid()) return;

    const val = this.reagendarModel();
    this.portalService
      .solicitarReagendamento(ag.id, val.data, val.hora_inicio, val.motivo_alteracao)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Solicitação enviada',
            detail: 'A recepção analisará sua sugestão de novo horário em breve.',
          });
          this.visible.set(false);
          this.updated.emit(updated);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível solicitar o reagendamento.',
          );
        },
      });
  }

  protected onSubmitCancelar(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    const ag = this.agendamento();
    if (!ag) return;

    this.cancelarForm.motivo_alteracao().markAsTouched();
    if (this.cancelarForm().invalid()) return;

    this.portalService
      .desmarcarConsulta(ag.id, this.cancelarModel().motivo_alteracao)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (updated) => {
          this.messageService.add({
            severity: updated.cobrar_taxa_cancelamento ? 'warn' : 'info',
            summary: updated.cobrar_taxa_cancelamento
              ? 'Cancelamento tardio registrado'
              : 'Consulta desmarcada',
            detail: updated.cobrar_taxa_cancelamento
              ? 'Por ocorrer com menos de 2h de antecedência, o cancelamento foi registrado como falta cobrada.'
              : 'Seu horário foi liberado sem custos.',
          });
          this.visible.set(false);
          this.updated.emit(updated);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível desmarcar a consulta.',
          );
        },
      });
  }
}
