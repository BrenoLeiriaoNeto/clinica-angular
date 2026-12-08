import { computed, inject, Service, signal } from '@angular/core';
import { BaseApiService } from '../../../core/http/base-api.service';
import {
  Anamnese,
  AnamneseFormModel,
  hasAnamneseContent,
  isTipoSanguineo,
} from '../models/anamnese.model';
import { catchError, defer, finalize, map, Observable, tap, throwError } from 'rxjs';
import { ANAMNESE_SELECT } from '../../../../database/queries';
import { UpsertAnamneseDto } from '../models/dtos/anamnese.dto';

function normalizeNullableText(value: string): string | null {
  const trimmed = value.trim();

  return trimmed.length > 0 ? trimmed : null;
}

@Service()
export class AnamneseService {
  private readonly api = inject(BaseApiService);

  private readonly _currentAnamnese = signal<Anamnese | null>(null);
  private readonly _loadedPacienteId = signal<string | null>(null);
  private readonly _activeLoads = signal(0);
  private readonly _isSubmitting = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly currentAnamnese = this._currentAnamnese.asReadonly();
  readonly loadedPacienteId = this._loadedPacienteId.asReadonly();
  readonly isLoading = computed(() => this._activeLoads() > 0);
  readonly isSubmitting = this._isSubmitting.asReadonly();
  readonly error = this._error.asReadonly();

  readonly currentAlergias = computed(() => {
    const alergias = this._currentAnamnese()?.alergias?.trim();

    return alergias && alergias.length > 0 ? alergias : null;
  });

  clear(): void {
    this._currentAnamnese.set(null);
    this._loadedPacienteId.set(null);
    this._error.set(null);
  }

  loadByPacienteId(pacienteId: string): Observable<Anamnese | null> {
    const cleanId = pacienteId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de paciente inválido.'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return this.api
        .get<Anamnese[]>('anamneses', {
          select: ANAMNESE_SELECT,
          paciente_id: `eq.${cleanId}`,
          limit: '1',
        })
        .pipe(
          map((rows) => rows[0] ?? null),
          tap((anamnese) => {
            this._currentAnamnese.set(anamnese);
            this._loadedPacienteId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível carregar a anamnese do paciente.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  saveAnamnese(
    pacienteId: string,
    formValue: AnamneseFormModel,
    existingId: string | null = null,
  ): Observable<Anamnese> {
    const cleanPacienteId = pacienteId.trim();

    if (!cleanPacienteId) return throwError(() => new Error('Identificador de paciente inválido.'));

    if (!hasAnamneseContent(formValue))
      return throwError(
        () => new Error('Preencha ao menos um campo clínico antes de salvar a anamnese.'),
      );

    const rawTipo = formValue.tipo_sanguineo.trim();

    if (rawTipo && !isTipoSanguineo(rawTipo))
      return throwError(() => new Error('Tipo sanguíneo inválido.'));

    const dto: UpsertAnamneseDto = {
      tipo_sanguineo: rawTipo && isTipoSanguineo(rawTipo) ? rawTipo : null,
      alergias: normalizeNullableText(formValue.alergias),
      condicoes_cronicas: normalizeNullableText(formValue.condicoes_cronicas),
      medicacoes_uso_continuo: normalizeNullableText(formValue.medicacoes_uso_continuo),
      cirurgias_previas: normalizeNullableText(formValue.cirurgias_previas),
      historico_familiar: normalizeNullableText(formValue.historico_familiar),
      observacoes_gerais: normalizeNullableText(formValue.observacoes_gerais),
    };

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      const request$ = existingId
        ? this.api.patchOne<Anamnese>('anamneses', dto, {
            id: `eq.${existingId}`,
            select: ANAMNESE_SELECT,
          })
        : this.api.postOne<Anamnese>(
            'anamneses',
            { paciente_id: cleanPacienteId, ...dto },
            'Não foi possível criar a anamnese',
            { select: ANAMNESE_SELECT },
          );

      return request$.pipe(
        tap((saved) => {
          this._currentAnamnese.set(saved);
          this._loadedPacienteId.set(cleanPacienteId);
        }),
        catchError((err) => {
          this._error.set('Não foi possível atualizar a anamnese do paciente');
          return throwError(() => err);
        }),
        finalize(() => this._isSubmitting.set(false)),
      );
    });
  }
}
