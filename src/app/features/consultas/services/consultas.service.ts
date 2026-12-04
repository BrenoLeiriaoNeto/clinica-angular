import { computed, inject, Service, signal } from '@angular/core';
import { BaseApiService } from '../../../core/http/base-api.service';
import { Consulta, DiagnosticoFormModel } from '../models/consulta.model';
import { catchError, defer, finalize, map, Observable, tap, throwError } from 'rxjs';
import { CONSULTA_SELECT } from '../../../../database/queries';
import { SaveConsultaDraftDto } from '../models/dtos/consulta.dto';

function normalizeNullableText(value: string): string | null {
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

@Service()
export class ConsultasService {
  private readonly api = inject(BaseApiService);

  private readonly _currentConsulta = signal<Consulta | null>(null);
  private readonly _loadedAgendamentoId = signal<string | null>(null);
  private readonly _historicoPaciente = signal<Consulta[]>([]);
  private readonly _activeLoads = signal(0);
  private readonly _isSubmitting = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _loadedHistoricoPacienteId = signal<string | null>(null);

  readonly currentConsulta = this._currentConsulta.asReadonly();
  readonly loadedAgendamentoId = this._loadedAgendamentoId.asReadonly();
  readonly historicoPaciente = this._historicoPaciente.asReadonly();
  readonly isLoading = computed(() => this._activeLoads() > 0);
  readonly isSubmitting = this._isSubmitting.asReadonly();
  readonly error = this._error.asReadonly();
  readonly loadedHistoricoPacienteId = this._loadedHistoricoPacienteId.asReadonly();

  clearCurrent(): void {
    this._currentConsulta.set(null);
    this._loadedAgendamentoId.set(null);
    this._historicoPaciente.set([]);
    this._error.set(null);
    this._loadedHistoricoPacienteId.set(null);
  }

  loadByAgendamentoId(agendamentoId: string): Observable<Consulta | null> {
    const cleanId = agendamentoId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de agendamento inválido.'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return this.api
        .get<Consulta[]>('consultas', {
          select: CONSULTA_SELECT,
          agendamento_id: `eq.${cleanId}`,
          limit: '1',
        })
        .pipe(
          map((rows) => rows[0] ?? null),
          tap((consulta) => {
            this._currentConsulta.set(consulta);
            this._loadedAgendamentoId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível carregar os dados da consulta');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  loadHistoricoPaciente(pacienteId: string): Observable<Consulta[]> {
    const cleanId = pacienteId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de paciente inválido'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);

      return this.api
        .get<Consulta[]>('consultas', {
          select: CONSULTA_SELECT,
          paciente_id: `eq.${cleanId}`,
          finalizada_em: 'not.is.null',
          order: 'finalizada_em.desc',
        })
        .pipe(
          tap((rows) => {
            this._historicoPaciente.set(rows);
            this._loadedHistoricoPacienteId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível carregar o histórico clínico do paciente.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  iniciarConsulta(agendamentoId: string): Observable<Consulta> {
    const cleanId = agendamentoId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de agendamento inválido.'));

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<Consulta>('iniciar_consulta', {
          p_agendamento_id: cleanId,
        })
        .pipe(
          tap((consulta) => {
            this._currentConsulta.set(consulta);
            this._loadedAgendamentoId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível iniciar o atendimento.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  salvarRascunho(consultaId: string, formValue: DiagnosticoFormModel): Observable<Consulta> {
    const cleanId = consultaId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de consulta inválido.'));

    const dto: SaveConsultaDraftDto = {
      queixa_evolucao: normalizeNullableText(formValue.queixa_evolucao),
      diagnostico: normalizeNullableText(formValue.diagnostico),
      cid_codigo: normalizeNullableText(formValue.cid_codigo)?.toUpperCase() ?? null,
      conduta_orientacoes: normalizeNullableText(formValue.conduta_orientacoes),
    };

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .patchOne<Consulta>('consultas', dto, {
          id: `eq.${cleanId}`,
          select: CONSULTA_SELECT,
        })
        .pipe(
          tap((updated) => {
            this._currentConsulta.set(updated);
            this._loadedAgendamentoId.set(updated.agendamento_id);
          }),
          catchError((err) => {
            this._error.set('Não foi possível salvar o rascunho da consulta.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  finalizarConsulta(consultaId: string, formValue: DiagnosticoFormModel): Observable<Consulta> {
    const cleanId = consultaId.trim();
    const diagnostico = formValue.diagnostico.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de consulta inválido.'));

    if (diagnostico.length < 5)
      return throwError(
        () => new Error('Informe o diagnóstico clínico (mínimo de 5 caracteres) para finalizar.'),
      );

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<Consulta>('finalizar_consulta', {
          p_consulta_id: cleanId,
          p_queixa_evolucao: normalizeNullableText(formValue.queixa_evolucao),
          p_diagnostico: diagnostico,
          p_cid_codigo: normalizeNullableText(formValue.cid_codigo)?.toUpperCase() ?? null,
          p_conduta_orientacoes: normalizeNullableText(formValue.conduta_orientacoes),
        })
        .pipe(
          tap((finalized) => {
            this._currentConsulta.set(finalized);
            this._loadedAgendamentoId.set(finalized.agendamento_id);
            this._historicoPaciente.update((prev) => [
              finalized,
              ...prev.filter((c) => c.id !== finalized.id),
            ]);
          }),
          catchError((err) => {
            this._error.set('Não foi possível finalizar a consulta.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }
}
