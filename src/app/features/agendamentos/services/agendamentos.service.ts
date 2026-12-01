import { computed, inject, Service, signal } from '@angular/core';
import { BaseApiService } from '../../../core/http/base-api.service';
import { Agendamento, MedicoResumo } from '../models/agendamento.model';
import {
  isActiveSlotStatus,
  toLocalDateKey,
  validateAppointmentSlot,
  willChargeCancellationFee,
} from '../utils/agenda-rules';
import { catchError, defer, finalize, Observable, tap, throwError } from 'rxjs';
import { AGENDAMENTOS_SELECT } from '../../../../database/queries';
import {
  CreateAgendamentoDto,
  ReagendarAgendamentoDto,
  SolicitarReagendamentoDto,
  TriagemDto,
} from '../models/dtos/agendamento.dto';
import { ClockService } from '../../../core/time/clock.service';

@Service()
export class AgendamentosService {
  private readonly api = inject(BaseApiService);
  private readonly clock = inject(ClockService);

  private readonly _agendamentos = signal<Agendamento[]>([]);
  private readonly _medicos = signal<MedicoResumo[]>([]);
  private readonly _activeLoads = signal(0);
  private readonly _isSubmitting = signal(false);
  private readonly _error = signal<string | null>(null);

  readonly agendamentos = this._agendamentos.asReadonly();
  readonly medicos = this._medicos.asReadonly();
  readonly isLoading = computed<boolean>(() => this._activeLoads() > 0);
  readonly isSubmitting = this._isSubmitting.asReadonly();
  readonly error = this._error.asReadonly();

  readonly solicitacoesReagendamento = computed(() =>
    this._agendamentos().filter((ag) => ag.status === 'REAGENDAMENTO_SOLICITADO'),
  );

  readonly filaDoDia = computed(() => {
    const todayKey = toLocalDateKey(this.clock.now());

    return this._agendamentos().filter(
      (ag) =>
        toLocalDateKey(new Date(ag.data_hora_inicio)) === todayKey && isActiveSlotStatus(ag.status),
    );
  });

  loadAgendamentos(): Observable<Agendamento[]> {
    return defer(() => {
      this._activeLoads.update((count) => count + 1);
      this._error.set(null);

      return this.api
        .get<Agendamento[]>('agendamentos', {
          select: AGENDAMENTOS_SELECT,
          order: 'data_hora_inicio.asc',
        })
        .pipe(
          tap((items) => this._agendamentos.set(items)),
          catchError((err) => {
            this._error.set('Não foi possível carregar a agenda médica.');
            return throwError(() => err);
          }),
          finalize(() => this._activeLoads.update((count) => Math.max(0, count - 1))),
        );
    });
  }

  loadMedicos(): Observable<MedicoResumo[]> {
    return defer(() => {
      this._activeLoads.update((count) => count + 1);

      return this.api
        .get<MedicoResumo[]>('perfis', {
          select: 'id,nome_completo,especialidade,documento,ativo',
          role: 'eq.MEDICO',
          ativo: 'eq.true',
          order: 'nome_completo.asc',
        })
        .pipe(
          tap((items) => this._medicos.set(items)),
          finalize(() => this._activeLoads.update((count) => Math.max(0, count - 1))),
        );
    });
  }

  agendar(dto: CreateAgendamentoDto, now: Date = new Date()): Observable<Agendamento> {
    if (!dto.paciente_id.trim() || !dto.medico_id.trim()) {
      return throwError(() => new Error('Selecione o paciente e o médico para o agendamento'));
    }

    const start = new Date(dto.data_hora_inicio);
    const validation = validateAppointmentSlot(start, now);
    if (!validation.valid) {
      return throwError(() => new Error(validation.reason));
    }

    const hasConflict = this._agendamentos().some(
      (ag) =>
        ag.medico_id === dto.medico_id &&
        isActiveSlotStatus(ag.status) &&
        new Date(ag.data_hora_inicio).getTime() === start.getTime(),
    );

    if (hasConflict) {
      return throwError(
        () => new Error('Este horário já está ocupado na agenda do médico selecionado.'),
      );
    }

    this._isSubmitting.set(true);
    this._error.set(null);

    return this.api
      .postOne<Agendamento>(
        'agendamentos',
        {
          paciente_id: dto.paciente_id.trim(),
          medico_id: dto.medico_id.trim(),
          data_hora_inicio: dto.data_hora_inicio,
          data_hora_fim: dto.data_hora_fim,
          status: 'AGENDADO' as const,
          observacoes: dto.observacoes.trim() || null,
        },
        'Não foi possível criar o agendamento.',
        {
          select: AGENDAMENTOS_SELECT,
        },
      )
      .pipe(
        tap((created) => {
          this._agendamentos.update((prev) =>
            [...prev, created].sort(
              (a, b) =>
                new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime(),
            ),
          );
        }),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  confirmarChegada(agendamentoId: string, triagem?: TriagemDto): Observable<Agendamento> {
    this._isSubmitting.set(true);
    this._error.set(null);

    const payload: Record<string, unknown> = {
      status: 'CONFIRMADO',
    };

    if (triagem) {
      payload['classificacao_triagem'] = triagem.classificacao_triagem;
      payload['notas_triagem'] = triagem.notas_triagem.trim() || null;
    }

    return this.api
      .patchOne<Agendamento>(
        'agendamentos',
        payload,
        {
          id: `eq.${agendamentoId}`,
          select: AGENDAMENTOS_SELECT,
        },
        'Agendamento não encontrado para confirmação de chegada.',
      )
      .pipe(
        tap((updated) => this.replaceInState(updated)),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  registrarTriagem(agendamentoId: string, dto: TriagemDto): Observable<Agendamento> {
    this._isSubmitting.set(true);
    this._error.set(null);

    return this.api
      .patchOne<Agendamento>(
        'agendamentos',
        {
          classificacao_triagem: dto.classificacao_triagem,
          notas_triagem: dto.notas_triagem.trim() || null,
        },
        {
          id: `eq.${agendamentoId}`,
          select: AGENDAMENTOS_SELECT,
        },
        'Agendamento não encontrado para atualizar triagem.',
      )
      .pipe(
        tap((updated) => this.replaceInState(updated)),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  reagendar(
    agendamentoId: string,
    dto: ReagendarAgendamentoDto,
    now: Date = new Date(),
  ): Observable<Agendamento> {
    const start = new Date(dto.data_hora_inicio);
    const validation = validateAppointmentSlot(start, now);

    if (!validation.valid) {
      return throwError(() => new Error(validation.reason));
    }

    const hasConflict = this._agendamentos().some(
      (ag) =>
        ag.id !== agendamentoId &&
        ag.medico_id === dto.medico_id &&
        isActiveSlotStatus(ag.status) &&
        new Date(ag.data_hora_inicio).getTime() === start.getTime(),
    );

    if (hasConflict) {
      return throwError(
        () => new Error('O novo horário selecionado já está ocupado na agenda deste médico.'),
      );
    }

    this._isSubmitting.set(true);
    this._error.set(null);

    return this.api
      .patchOne<Agendamento>(
        'agendamentos',
        {
          medico_id: dto.medico_id.trim(),
          data_hora_inicio: dto.data_hora_inicio,
          data_hora_fim: dto.data_hora_fim,
          status: 'AGENDADO',
          motivo_alteracao: dto.motivo_alteracao.trim() || null,
          horario_sugerido_paciente: null,
        },
        {
          id: `eq.${agendamentoId}`,
          select: AGENDAMENTOS_SELECT,
        },
        'Agendamento não encontrado para reagendamento.',
      )
      .pipe(
        tap((updated) => this.replaceInState(updated)),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  desmarcar(
    agendamento: Agendamento,
    motivo: string,
    now: Date = new Date(),
  ): Observable<Agendamento> {
    if (!isActiveSlotStatus(agendamento.status) || agendamento.status === 'CONCLUIDO') {
      return throwError(() => new Error('Este agendamento não pode ser mais desmarcado.'));
    }

    const cobrarTaxa = willChargeCancellationFee(agendamento.data_hora_inicio, now);
    const novoStatus = cobrarTaxa ? 'FALTA_COBRADA' : 'CANCELADO';

    this._isSubmitting.set(true);
    this._error.set(null);

    return this.api
      .patchOne<Agendamento>(
        'agendamentos',
        {
          status: novoStatus,
          cobrar_taxa_cancelamento: cobrarTaxa,
          motivo_alteracao: motivo.trim() || null,
        },
        {
          id: `eq.${agendamento.id}`,
          select: AGENDAMENTOS_SELECT,
        },
        'Agendamento não foi encontrado para desmarcar.',
      )
      .pipe(
        tap((updated) => this.replaceInState(updated)),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  solicitarReagendamento(
    agendamentoId: string,
    dto: SolicitarReagendamentoDto,
  ): Observable<Agendamento> {
    if (dto.motivo_alteracao.trim().length < 5) {
      return throwError(() => new Error('Descreva o motivo da solicitação (mínimo 5 caracteres).'));
    }

    this._isSubmitting.set(true);
    this._error.set(null);

    return this.api
      .patchOne<Agendamento>(
        'agendamentos',
        {
          status: 'REAGENDAMENTO_SOLICITADO',
          motivo_alteracao: dto.motivo_alteracao.trim(),
          horario_sugerido_paciente: dto.horario_sugerido_paciente,
        },
        {
          id: `eq.${agendamentoId}`,
          select: AGENDAMENTOS_SELECT,
        },
        'Agendamento não encontrado para solicitação de reagendamento.',
      )
      .pipe(
        tap((updated) => this.replaceInState(updated)),
        finalize(() => this._isSubmitting.set(false)),
      );
  }

  private replaceInState(updated: Agendamento): void {
    this._agendamentos.update((prev) =>
      prev
        .map((item) => (item.id === updated.id ? updated : item))
        .sort(
          (a, b) => new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime(),
        ),
    );
  }
}
