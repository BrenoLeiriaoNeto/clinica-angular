import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  output,
  signal,
  untracked,
} from '@angular/core';
import {
  Anamnese,
  AnamneseFormModel,
  hasAnamneseContent,
  TIPO_SANGUINEO_OPTIONS,
} from '../../models/anamnese.model';
import { DatePipe } from '@angular/common';
import { MessageService } from '@openng/optimus-ui/api';
import { AnamneseService } from '../../services/anamnese.service';
import { Subscription } from 'rxjs';
import { form, maxLength, FormField } from '@angular/forms/signals';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Button } from '@openng/optimus-ui/button';
import { Message } from '@openng/optimus-ui/message';

const EMPTY_FORM: AnamneseFormModel = {
  tipo_sanguineo: '',
  alergias: '',
  condicoes_cronicas: '',
  medicacoes_uso_continuo: '',
  cirurgias_previas: '',
  historico_familiar: '',
  observacoes_gerais: '',
};

@Component({
  imports: [DatePipe, Button, FormField, Message],
  selector: 'app-anamnese-panel',
  styleUrl: './anamnese-panel.scss',
  templateUrl: './anamnese-panel.html',
})
export class AnamnesePanel {
  private readonly destroyRef = inject(DestroyRef);
  private readonly messageService = inject(MessageService);
  private readonly anamneseService = inject(AnamneseService);

  private loadSub: Subscription | null = null;

  readonly pacienteId = input.required<string>();
  readonly pacienteNome = input('Paciente');
  readonly readOnly = input(false);
  readonly anamneseSaved = output<Anamnese>();

  protected readonly tipoSanguineoOptions = TIPO_SANGUINEO_OPTIONS;
  protected readonly isEditing = signal(false);
  protected readonly submitError = signal<string | null>(null);

  protected readonly formModel = signal<AnamneseFormModel>({ ...EMPTY_FORM });

  protected readonly anamneseForm = form(this.formModel, (path) => {
    maxLength(path.alergias, 500, { message: 'Limite de 500 caracteres.' });
    maxLength(path.condicoes_cronicas, 1000, { message: 'Limite de 1000 caracteres.' });
    maxLength(path.medicacoes_uso_continuo, 1000, { message: 'Limite de 1000 caracteres.' });
    maxLength(path.cirurgias_previas, 1000, { message: 'Limite de 1000 caracteres.' });
    maxLength(path.historico_familiar, 1000, { message: 'Limite de 1000 caracteres.' });
    maxLength(path.observacoes_gerais, 1500, { message: 'Limite de 1500 caracteres.' });
  });

  protected readonly anamnese = computed(() => {
    if (this.anamneseService.loadedPacienteId() !== this.pacienteId()) return null;

    return this.anamneseService.currentAnamnese();
  });

  protected readonly alergiasAlerta = computed(() => {
    const texto = this.anamnese()?.alergias?.trim();

    return texto && texto.length > 0 ? texto : null;
  });

  protected readonly hasAnyFieldFilled = computed(() => hasAnamneseContent(this.formModel()));

  constructor() {
    this.destroyRef.onDestroy(() => this.loadSub?.unsubscribe());

    effect(() => {
      const id = this.pacienteId();

      untracked(() => {
        this.isEditing.set(false);
        this.submitError.set(null);
        this.loadSub?.unsubscribe();

        if (!id) {
          this.anamneseService.clear();
          return;
        }

        this.loadSub = this.anamneseService
          .loadByPacienteId(id)
          .subscribe({ error: () => undefined });
      });
    });
  }

  protected startEditing(): void {
    if (this.readOnly()) return;

    const current = this.anamnese();
    this.submitError.set(null);

    this.anamneseForm().reset({
      tipo_sanguineo: current?.tipo_sanguineo ?? '',
      alergias: current?.alergias ?? '',
      condicoes_cronicas: current?.condicoes_cronicas ?? '',
      medicacoes_uso_continuo: current?.medicacoes_uso_continuo ?? '',
      cirurgias_previas: current?.cirurgias_previas ?? '',
      historico_familiar: current?.historico_familiar ?? '',
      observacoes_gerais: current?.observacoes_gerais ?? '',
    });
    this.isEditing.set(true);
  }

  protected cancelEditing(): void {
    this.submitError.set(null);
    this.isEditing.set(false);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    this.submitError.set(null);

    if (this.readOnly() || this.anamneseForm().invalid()) return;

    if (!this.hasAnyFieldFilled()) {
      this.submitError.set('Preencha ao menos um campo clínico antes de salvar a anamnese.');
      return;
    }

    const existingId = this.anamnese()?.id ?? null;

    this.anamneseService
      .saveAnamnese(this.pacienteId(), this.formModel(), existingId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (saved) => {
          this.isEditing.set(false);
          this.messageService.add({
            severity: 'success',
            summary: existingId ? 'Anamnese atualizada' : 'Anamnese criada',
            detail: `Ficha clínica de ${this.pacienteNome()} salva com sucesso.`,
          });
          this.anamneseSaved.emit(saved);
        },
        error: (err: unknown) => {
          this.submitError.set(
            err instanceof Error ? err.message : 'Não foi possível salvar a anamnese do paciente',
          );
        },
      });
  }
}
