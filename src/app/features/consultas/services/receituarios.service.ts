import { computed, inject, Service, signal } from '@angular/core';
import { BaseApiService } from '../../../core/http/base-api.service';
import { Receituario, ReceituarioDetalhado } from '../models/receituario.model';
import { catchError, defer, finalize, map, Observable, switchMap, tap, throwError } from 'rxjs';
import { RECEITUARIO_REEMISSAO_SELECT, RECEITUARIO_SELECT } from '../../../../database/queries';
import { SalvarReceituarioDto } from '../models/dtos/receituario.dto';

@Service()
export class ReceituariosService {
  private readonly api = inject(BaseApiService);

  private readonly _currentReceituario = signal<Receituario | null>(null);
  private readonly _loadedConsultaId = signal<string | null>(null);
  private readonly _activeLoads = signal(0);
  private readonly _isSubmitting = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _solicitacoesReemissao = signal<ReceituarioDetalhado[]>([]);

  readonly currentReceituario = this._currentReceituario.asReadonly();
  readonly loadedConsultaId = this._loadedConsultaId.asReadonly();
  readonly isLoading = computed(() => this._activeLoads() > 0);
  readonly isSubmitting = this._isSubmitting.asReadonly();
  readonly error = this._error.asReadonly();
  readonly solicitacoesReemissao = this._solicitacoesReemissao.asReadonly();

  clear(): void {
    this._currentReceituario.set(null);
    this._loadedConsultaId.set(null);
    this._solicitacoesReemissao.set([]);
    this._error.set(null);
  }

  loadByConsultaId(consultaId: string): Observable<Receituario | null> {
    const cleanId = consultaId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de consulta inválido.'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return this.api
        .get<Receituario[]>('receituarios', {
          select: RECEITUARIO_SELECT,
          consulta_id: `eq.${cleanId}`,
          limit: '1',
        })
        .pipe(
          map((rows) => rows[0] ?? null),
          tap((receituario) => {
            this._currentReceituario.set(receituario);
            this._loadedConsultaId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível carregar o receituário desta consulta.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  loadSolicitacoesReemissaoMedico(medicoId: string): Observable<ReceituarioDetalhado[]> {
    const cleanId = medicoId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador do médico inválido.'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return this.api
        .get<ReceituarioDetalhado[]>('receituarios', {
          select: RECEITUARIO_REEMISSAO_SELECT,
          medico_id: `eq.${cleanId}`,
          status: 'eq.REEMISSAO_SOLICITADA',
          order: 'emitido_em.desc',
        })
        .pipe(
          tap((rows) => this._solicitacoesReemissao.set(rows)),
          catchError((err) => {
            this._error.set('Não foi possível carregar as solicitações de reemissão.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  salvarReceituario(dto: SalvarReceituarioDto): Observable<Receituario> {
    const cleanConsultaId = dto.consulta_id.trim();

    if (!cleanConsultaId) return throwError(() => new Error('Identificador de consulta inválido.'));

    if (dto.itens.length === 0)
      return throwError(
        () => new Error('Adicione ao menos um medicamento antes de salvar o receituário.'),
      );

    if (!Number.isInteger(dto.validade_dias) || dto.validade_dias < 1 || dto.validade_dias > 180)
      return throwError(() => new Error('A validade deve ficar entre 1 e 180 dias.'));

    const sanitizedItems = dto.itens.map((item) => ({
      medicamento_id: item.medicamento_id,
      medicamento_nome: item.medicamento_nome.trim(),
      dosagem: item.dosagem.trim(),
      frequencia: item.frequencia.trim(),
      duracao_dias: Math.trunc(item.duracao_dias),
      instrucoes: item.instrucoes?.trim() ? item.instrucoes.trim() : null,
    }));

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<Receituario>('salvar_receituario', {
          p_consulta_id: cleanConsultaId,
          p_validade_dias: dto.validade_dias,
          p_observacoes_gerais: dto.observacoes_gerais?.trim() || null,
          p_itens: sanitizedItems,
        })
        .pipe(
          switchMap(() =>
            this.api.get<Receituario[]>('receituarios', {
              select: RECEITUARIO_SELECT,
              consulta_id: `eq.${cleanConsultaId}`,
              limit: '1',
            }),
          ),
          map((rows) => {
            const loaded = rows[0];
            if (!loaded)
              throw new Error('Receituário salvo, mas não foi possível recarregar os itens.');

            return loaded;
          }),
          tap((loaded) => {
            this._currentReceituario.set(loaded);
            this._loadedConsultaId.set(cleanConsultaId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível salvar o receituário.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  removerReceituario(consultaId: string): Observable<void> {
    const cleanId = consultaId.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de consulta inválido.'));

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<void>('remover_receituario', {
          p_consulta_id: cleanId,
        })
        .pipe(
          tap(() => {
            this._currentReceituario.set(null);
            this._loadedConsultaId.set(cleanId);
          }),
          catchError((err) => {
            this._error.set('Não foi possível remover o receituário.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  responderReemissao(
    receituarioId: string,
    aprovar: boolean,
    justificativa: string,
    validadeDias = 30,
  ): Observable<Receituario> {
    const cleanId = receituarioId.trim();
    const cleanJust = justificativa.trim();

    if (!cleanId) return throwError(() => new Error('Identificador do receituário inválido.'));

    if (cleanJust.length < 5)
      return throwError(
        () => new Error('Informe a justificativa clínica (mínimo de 5 caracteres).'),
      );

    if (aprovar && (!Number.isInteger(validadeDias) || validadeDias < 1 || validadeDias > 180))
      return throwError(() => new Error('A validade deve ficar entre 1 e 180 dias.'));

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<Receituario>('responder_reemissao_receituario', {
          p_receituario_id: cleanId,
          p_aprovar: aprovar,
          p_justificativa: cleanJust,
          p_validade_dias: validadeDias,
        })
        .pipe(
          tap((updated) => {
            this._solicitacoesReemissao.update((prev) => prev.filter((r) => r.id !== updated.id));
            if (this._currentReceituario()?.id === updated.id) {
              this._currentReceituario.update((curr) => (curr ? { ...curr, ...updated } : null));
            }
          }),
          catchError((err) => {
            this._error.set('Não foi possível registrar a decisão de reemissão.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }
}
