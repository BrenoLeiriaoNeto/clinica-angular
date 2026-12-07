import { computed, inject, Service, signal } from '@angular/core';
import { BaseApiService } from '../../../core/http/base-api.service';
import { AuthService } from '../../../core/auth/auth.service';
import { ClockService } from '../../../core/time/clock.service';
import { Agendamento } from '../../agendamentos/models/agendamento.model';
import { Consulta } from '../../consultas/models/consulta.model';
import {
  HorarioOcupadoSlot,
  MedicoVitrine,
  PortalConsultaHistoricoItem,
  PortalReceituarioResumo,
} from '../models/portal-paciente.model';
import {
  catchError,
  defer,
  finalize,
  forkJoin,
  map,
  Observable,
  switchMap,
  tap,
  throwError,
} from 'rxjs';
import {
  AGENDAMENTOS_SELECT,
  CONSULTA_SELECT,
  PORTAL_RECEITUARIO_DETALHE_SELECT,
  PORTAL_RECEITUARIO_RESUMO_SELECT,
} from '../../../../database/queries';
import { buildDayRangeIso, buildSlotIsoRange } from '../utils/portal-slots';
import {
  getEffectiveReceituarioStatus,
  ReceituarioDetalhado,
} from '../../consultas/models/receituario.model';

@Service()
export class PortalPacienteService {
  private readonly api = inject(BaseApiService);
  private readonly authService = inject(AuthService);
  private readonly clock = inject(ClockService);

  private readonly _agendamentos = signal<Agendamento[]>([]);
  private readonly _consultasFinalizadas = signal<Consulta[]>([]);
  private readonly _medicos = signal<MedicoVitrine[]>([]);
  private readonly _receituariosResumo = signal<PortalReceituarioResumo[]>([]);
  private readonly _activeLoads = signal(0);
  private readonly _isSubmitting = signal(false);
  private readonly _error = signal<string | null>(null);
  private readonly _receituariosDetalhados = signal<ReceituarioDetalhado[]>([]);

  readonly agendamentos = this._agendamentos.asReadonly();
  readonly consultasFinalizadas = this._consultasFinalizadas.asReadonly();
  readonly medicos = this._medicos.asReadonly();
  readonly receituariosResumo = this._receituariosResumo.asReadonly();
  readonly isLoading = computed(() => this._activeLoads() > 0);
  readonly isSubmitting = this._isSubmitting.asReadonly();
  readonly error = this._error.asReadonly();
  readonly receituariosDetalhados = this._receituariosDetalhados.asReadonly();

  readonly especialidades = computed(() => {
    const set = new Set<string>();
    for (const m of this._medicos()) {
      const esp = m.especialidade?.trim();
      if (esp) set.add(esp);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  });

  readonly proximasConsultas = computed(() => {
    const nowMs = this.clock.now().getTime();

    return this._agendamentos()
      .filter((ag) => {
        if (ag.status === 'CONCLUIDO' || ag.status === 'CANCELADO' || ag.status === 'FALTA_COBRADA')
          return false;

        if (ag.status === 'EM_ATENDIMENTO' || ag.status === 'CONFIRMADO') return true;

        return new Date(ag.data_hora_fim).getTime() >= nowMs - 24 * 60 * 60_000;
      })
      .sort(
        (a, b) => new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime(),
      );
  });

  readonly proximaConsulta = computed(() => this.proximasConsultas()[0] ?? null);

  readonly historicoConsultas = computed<PortalConsultaHistoricoItem[]>(() => {
    const consultasByAg = new Map<string, Consulta>();

    for (const c of this._consultasFinalizadas()) {
      consultasByAg.set(c.agendamento_id, c);
    }

    const activeIds = new Set(this.proximasConsultas().map((a) => a.id));

    return this._agendamentos()
      .filter((ag) => !activeIds.has(ag.id))
      .sort(
        (a, b) => new Date(b.data_hora_inicio).getTime() - new Date(a.data_hora_inicio).getTime(),
      )
      .map((agendamento) => ({
        agendamento,
        consulta: consultasByAg.get(agendamento.id) ?? null,
      }));
  });

  readonly receituariosStats = computed(() => {
    const list = this._receituariosResumo();
    const now = this.clock.now();

    let ativos = 0;
    let vencidos = 0;
    let emReemissao = 0;

    for (const r of list) {
      const effective = getEffectiveReceituarioStatus(r, now);
      if (effective === 'REEMISSAO_SOLICITADA') {
        emReemissao += 1;
      } else if (effective === 'VENCIDO') {
        vencidos += 1;
      } else if (effective === 'ATIVO' || effective === 'REEMITIDO') {
        ativos += 1;
      }
    }

    return { total: list.length, ativos, vencidos, emReemissao };
  });

  clear(): void {
    this._agendamentos.set([]);
    this._consultasFinalizadas.set([]);
    this._medicos.set([]);
    this._receituariosResumo.set([]);
    this._receituariosDetalhados.set([]);
    this._error.set(null);
  }

  loadPortalData(): Observable<void> {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return throwError(() => new Error('Sessão de paciente não encontrada.'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return forkJoin({
        agendamentos: this.api.get<Agendamento[]>('agendamentos', {
          select: AGENDAMENTOS_SELECT,
          paciente_id: `eq.${userId}`,
          order: 'data_hora_inicio.desc',
        }),
        consultas: this.api.get<Consulta[]>('consultas', {
          select: CONSULTA_SELECT,
          paciente_id: `eq.${userId}`,
          finalizada_em: 'not.is.null',
          order: 'finalizada_em.desc',
        }),
        medicos: this.api.get<MedicoVitrine[]>('perfis', {
          select: 'id,nome_completo,especialidade,documento',
          role: 'eq.MEDICO',
          ativo: 'eq.true',
          order: 'nome_completo.asc',
        }),
        receituarios: this.api.get<PortalReceituarioResumo[]>('receituarios', {
          select: PORTAL_RECEITUARIO_RESUMO_SELECT,
          paciente_id: `eq.${userId}`,
          order: 'emitido_em.desc',
        }),
      }).pipe(
        tap(({ agendamentos, consultas, medicos, receituarios }) => {
          this._agendamentos.set(agendamentos);
          this._consultasFinalizadas.set(consultas);
          this._medicos.set(medicos);
          this._receituariosResumo.set(receituarios);
        }),
        map(() => undefined),
        catchError((err) => {
          this._error.set('Não foi possível carregar os dados do seu portal.');
          return throwError(() => err);
        }),
        finalize(() => {
          this._activeLoads.update((n) => Math.max(0, n - 1));
        }),
      );
    });
  }

  loadHorariosOcupados(medicoId: string, dateKey: string): Observable<HorarioOcupadoSlot[]> {
    const cleanMedico = medicoId.trim();
    if (!cleanMedico || !dateKey)
      return throwError(() => new Error('Selecione médico e data válidos.'));

    const range = buildDayRangeIso(dateKey);

    return this.api.rpc<HorarioOcupadoSlot[]>('listar_horarios_ocupados_medico', {
      p_medico_id: cleanMedico,
      p_data_inicio: range.inicio,
      p_data_fim: range.fim,
    });
  }

  agendarConsulta(
    medicoId: string,
    dateKey: string,
    horaInicio: string,
    observacoes: string,
  ): Observable<Agendamento> {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return throwError(() => new Error('Sessão de paciente não encontrada.'));

    if (!medicoId || !dateKey || !horaInicio)
      return throwError(() => new Error('Selecione médico, data e horário livre.'));

    const { data_hora_inicio, data_hora_fim } = buildSlotIsoRange(dateKey, horaInicio);

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .postOne<Agendamento>(
          'agendamentos',
          {
            paciente_id: userId,
            medico_id: medicoId,
            data_hora_inicio,
            data_hora_fim,
            status: 'AGENDADO',
            observacoes: observacoes.trim() || null,
          },
          'Não foi possível confirmar o agendamento',
          { select: AGENDAMENTOS_SELECT },
        )
        .pipe(
          tap((created) => {
            this._agendamentos.update((prev) => [created, ...prev]);
          }),
          catchError((err) => {
            this._error.set('Não foi possível confirmar o agendamento.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  loadMeusReceituarios(): Observable<ReceituarioDetalhado[]> {
    const userId = this.authService.currentUser()?.id;
    if (!userId) return throwError(() => new Error('Sessão de paciente não encontrada'));

    return defer(() => {
      this._activeLoads.update((n) => n + 1);
      this._error.set(null);

      return this.api
        .get<ReceituarioDetalhado[]>('receituarios', {
          select: PORTAL_RECEITUARIO_DETALHE_SELECT,
          paciente_id: `eq.${userId}`,
          order: 'emitido_em.desc',
        })
        .pipe(
          tap((rows) => {
            this._receituariosDetalhados.set(rows);
            this._receituariosResumo.set(
              rows.map((r) => ({
                id: r.id,
                consulta_id: r.consulta_id,
                emitido_em: r.emitido_em,
                validade_ate: r.validade_ate,
                status: r.status,
              })),
            );
          }),
          catchError((err) => {
            this._error.set('Não foi possível carregar seus receituários.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((n) => Math.max(0, n - 1))),
        );
    });
  }

  solicitarReagendamento(
    agendamentoId: string,
    dateKey: string,
    horaInicio: string,
    motivo: string,
  ): Observable<Agendamento> {
    const cleanMotivo = motivo.trim();
    if (!agendamentoId || !dateKey || !horaInicio || cleanMotivo.length < 5)
      return throwError(
        () => new Error('Informe a nova data, horário sugerido e motivo (mín. 5 caracteres.)'),
      );

    const { data_hora_inicio } = buildSlotIsoRange(dateKey, horaInicio);

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .patchOne<Agendamento>(
          'agendamentos',
          {
            status: 'REAGENDAMENTO_SOLICITADO',
            horario_sugerido_paciente: data_hora_inicio,
            motivo_alteracao: cleanMotivo,
          },
          { id: `eq.${agendamentoId}`, select: AGENDAMENTOS_SELECT },
        )
        .pipe(
          tap((updated) => {
            this._agendamentos.update((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a)),
            );
          }),
          catchError((err) => {
            this._error.set('Não foi possível enviar a solicitação de reagendamento.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  solicitarReemissaoReceituario(
    receituarioId: string,
    motivo: string,
  ): Observable<ReceituarioDetalhado> {
    const cleanId = receituarioId.trim();
    const cleanMotivo = motivo.trim();

    if (!cleanId) return throwError(() => new Error('Identificador de receituário inválido.'));

    if (cleanMotivo.length < 10)
      return throwError(
        () => new Error('Informe o motivo da solicitação (mínimo de 10 caracteres).'),
      );

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .rpc<ReceituarioDetalhado>('solicitar_reemissao_receituario', {
          p_receituario_id: cleanId,
          p_motivo: cleanMotivo,
        })
        .pipe(
          switchMap(() =>
            this.api.get<ReceituarioDetalhado[]>('receituarios', {
              select: PORTAL_RECEITUARIO_DETALHE_SELECT,
              id: `eq.${cleanId}`,
              limit: '1',
            }),
          ),
          map((rows) => {
            const updated = rows[0];
            if (!updated)
              throw new Error(
                'Solicitação enviada, mas não foi possível recarregar o receituário.',
              );

            return updated;
          }),
          tap((updated) => {
            this._receituariosDetalhados.update((prev) =>
              prev.map((r) => (r.id === updated.id ? updated : r)),
            );
            this._receituariosResumo.update((prev) =>
              prev.map((r) =>
                r.id === updated.id
                  ? {
                      id: updated.id,
                      consulta_id: updated.consulta_id,
                      emitido_em: updated.emitido_em,
                      validade_ate: updated.validade_ate,
                      status: updated.status,
                    }
                  : r,
              ),
            );
          }),
          catchError((err) => {
            this._error.set('Não foi possível enviar a solicitação de reemissão.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }

  desmarcarConsulta(agendamentoId: string, motivo: string): Observable<Agendamento> {
    const cleanMotivo = motivo.trim();
    if (!agendamentoId || cleanMotivo.length < 5)
      return throwError(() => new Error('Informe o motivo do cancelamento (mín. 5 caracteres)'));

    return defer(() => {
      this._isSubmitting.set(true);
      this._error.set(null);

      return this.api
        .patchOne<Agendamento>(
          'agendamentos',
          {
            status: 'CANCELADO',
            motivo_alteracao: cleanMotivo,
          },
          { id: `eq.${agendamentoId}`, select: AGENDAMENTOS_SELECT },
        )
        .pipe(
          tap((updated) => {
            this._agendamentos.update((prev) =>
              prev.map((a) => (a.id === updated.id ? updated : a)),
            );
          }),
          catchError((err) => {
            this._error.set('Não foi possível desmarcar a consulta.');
            return throwError(() => err);
          }),
          finalize(() => this._isSubmitting.set(false)),
        );
    });
  }
}
