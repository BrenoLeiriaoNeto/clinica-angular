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
import { ClockService } from '../../../../core/time/clock.service';
import { MessageService } from '@openng/optimus-ui/api';
import { PortalPacienteService } from '../../services/portal-paciente.service';
import { DatePicker } from '@openng/optimus-ui/datepicker';
import {
  HorarioOcupadoSlot,
  MedicoVitrine,
  PacienteAgendarFormModel,
} from '../../models/portal-paciente.model';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import {
  getNextBusinessDay,
  normalizeLocalDate,
  parseLocalDateKey,
  toLocalDateKey,
} from '../../../agendamentos/utils/agenda-rules';
import { form, maxLength, required, FormField } from '@angular/forms/signals';
import { buildAvailablePatientSlots } from '../../utils/portal-slots';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';
import { Dialog } from '@openng/optimus-ui/dialog';
import { InputText } from '@openng/optimus-ui/inputtext';

@Component({
  imports: [Button, FormField, DatePicker, Message, InputText, Dialog],
  selector: 'app-paciente-agendar-dialog',
  styleUrl: './paciente-agendar-dialog.scss',
  templateUrl: './paciente-agendar-dialog.html',
})
export class PacienteAgendarDialog {
  private readonly destroyRef = inject(DestroyRef);
  private readonly clock = inject(ClockService);
  private readonly messageService = inject(MessageService);
  protected readonly portalService = inject(PortalPacienteService);

  private readonly datePickerRef = viewChild(DatePicker);
  private lastSyncedPicker: DatePicker | undefined;
  private lastSyncedDateKey: string | null = null;

  readonly visible = model(false);
  readonly medicos = input<readonly MedicoVitrine[]>([]);
  readonly especialidades = input<readonly string[]>([]);
  readonly appointmentCreated = output<Agendamento>();

  protected readonly minDate = computed(() => normalizeLocalDate(this.clock.now()));
  protected readonly disabledWeekDays = [0, 6];

  protected readonly searchMedico = signal('');
  protected readonly selectedEspecialidade = signal('');
  protected readonly ocupados = signal<HorarioOcupadoSlot[]>([]);
  protected readonly isLoadingSlots = signal(false);
  protected readonly slotsError = signal<string | null>(null);
  protected readonly submitError = signal<string | null>(null);

  protected readonly formModel = signal<PacienteAgendarFormModel>({
    medico_id: '',
    data: toLocalDateKey(getNextBusinessDay()),
    hora_inicio: '',
    observacoes: '',
  });

  protected readonly agendarForm = form(this.formModel, (path) => {
    required(path.medico_id, { message: 'Escolha um profissional médico.' });
    required(path.data, { message: 'Selecione uma data útil.' });
    required(path.hora_inicio, { message: 'Escolha um horário disponível.' });
    maxLength(path.observacoes, 500, { message: 'Limite de 500 caracteres.' });
  });

  protected readonly selectedMedicoId = computed(() => this.formModel().medico_id);
  protected readonly selectedDateKey = computed(() => this.formModel().data);

  protected readonly filteredMedicos = computed(() => {
    const query = this.searchMedico().trim().toLowerCase();
    const esp = this.selectedEspecialidade();

    return this.medicos().filter((m) => {
      if (esp && (m.especialidade ?? '') !== esp) return false;
      if (!query) return true;

      return (
        m.nome_completo.toLowerCase().includes(query) ||
        (m.especialidade ?? '').toLowerCase().includes(query)
      );
    });
  });

  protected readonly availableSlots = computed(() =>
    buildAvailablePatientSlots(this.selectedDateKey(), this.ocupados(), this.clock.now()),
  );

  protected readonly morningSlots = computed(() =>
    this.availableSlots().filter((s) => s.turno === 'MANHA'),
  );

  protected readonly afternoonSlots = computed(() =>
    this.availableSlots().filter((s) => s.turno === 'TARDE'),
  );

  constructor() {
    effect(() => {
      if (!this.visible()) return;

      const defaultMedico = this.medicos()[0]?.id ?? '';
      const defaultDate = toLocalDateKey(getNextBusinessDay(this.clock.now()));

      untracked(() => {
        this.searchMedico.set('');
        this.selectedEspecialidade.set('');
        this.submitError.set(null);
        this.slotsError.set(null);
        this.agendarForm().reset({
          medico_id: defaultMedico,
          data: defaultDate,
          hora_inicio: '',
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

      if (picker === this.lastSyncedPicker && dateKey === this.lastSyncedDateKey) return;

      this.lastSyncedPicker = picker;
      this.lastSyncedDateKey = dateKey;

      untracked(() => {
        picker.writeValue(dateKey ? parseLocalDateKey(dateKey) : null);
      });
    });

    effect((onCleanup) => {
      if (!this.visible()) return;
      const medicoId = this.selectedMedicoId();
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
            this.slotsError.set(
              'Não foi possível consultar os horários disponíveis deste profissional.',
            );
          },
        });

        onCleanup(() => {
          sub.unsubscribe();
          this.isLoadingSlots.set(false);
        });
      });
    });
  }

  protected onSearchInput(event: Event): void {
    this.searchMedico.set((event.target as HTMLInputElement).value);
  }

  protected onEspecialidadeChange(event: Event): void {
    this.selectedEspecialidade.set((event.target as HTMLSelectElement).value);
  }

  protected selectMedico(medicoId: string): void {
    this.formModel.update((prev) => ({
      ...prev,
      medico_id: medicoId,
      hora_inicio: prev.medico_id === medicoId ? prev.hora_inicio : '',
    }));
    this.agendarForm.medico_id().markAsTouched();
  }

  protected onDateSelect(date: Date): void {
    const nextDateKey = toLocalDateKey(normalizeLocalDate(date));
    this.lastSyncedDateKey = nextDateKey;
    this.formModel.update((prev) => ({
      ...prev,
      data: nextDateKey,
      hora_inicio: prev.data === nextDateKey ? prev.hora_inicio : '',
    }));
    this.agendarForm.data().markAsTouched();
  }

  protected selectTime(hora_inicio: string): void {
    this.formModel.update((prev) => ({ ...prev, hora_inicio }));
    this.agendarForm.hora_inicio().markAsTouched();
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    this.agendarForm.medico_id().markAsTouched();
    this.agendarForm.data().markAsTouched();
    this.agendarForm.hora_inicio().markAsTouched();
    this.agendarForm.observacoes().markAsTouched();

    if (this.agendarForm().invalid()) return;

    const val = this.formModel();
    this.portalService
      .agendarConsulta(val.medico_id, val.data, val.hora_inicio, val.observacoes)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (created) => {
          this.messageService.add({
            severity: 'success',
            summary: 'Consulta agendada',
            detail:
              'Seu horário foi reservado. Lembre-se de chegar com 15 minutos de antecedência.',
          });
          this.visible.set(false);
          this.appointmentCreated.emit(created);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error
              ? err.message
              : 'Este horário não está mais disponível. Escolha outro horário livre.',
          );
        },
      });
  }
}
