import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  linkedSignal,
  OnInit,
  signal,
  untracked,
} from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { MessageService } from '@openng/optimus-ui/api';
import { AgendamentosService } from '../../../agendamentos/services/agendamentos.service';
import { ConsultasService } from '../../services/consultas.service';
import { AnamneseService } from '../../services/anamnese.service';
import { sortAppointmentsForTimeline } from '../../../dashboard/utils/dashboard-utils';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DatePipe } from '@angular/common';
import { AnamnesePanel } from '../../components/anamnese-panel/anamnese-panel';
import { Button } from '@openng/optimus-ui/button';
import { DiagnosticoPanel } from '../../components/diagnostico-panel/diagnostico-panel';
import { PatientContextBanner } from '../../components/patient-context-banner/patient-context-banner';
import { StatusBadge } from '../../../../shared/components/status-badge/status-badge';
import { Message } from '@openng/optimus-ui/message';
import { PageHeader } from '../../../../shared/components/page-header/page-header';
import { RouterLink } from '@angular/router';
import { ReceituarioPanel } from '../../components/receituario-panel/receituario-panel';
import { ReceituariosService } from '../../services/receituarios.service';
import { ReemissoesMedicoPanel } from '../../components/reemissoes-medico-panel/reemissoes-medico-panel';

export type ConsultaWorkspaceTab = 'DIAGNOSTICO' | 'ANAMNESE' | 'RECEITUARIO' | 'HISTORICO';

@Component({
  imports: [
    DatePipe,
    RouterLink,
    AnamnesePanel,
    Button,
    DiagnosticoPanel,
    PatientContextBanner,
    StatusBadge,
    Message,
    PageHeader,
    ReceituarioPanel,
    ReemissoesMedicoPanel,
  ],
  selector: 'app-consultas-page',
  styleUrl: './consultas.scss',
  templateUrl: './consultas.html',
})
export class ConsultasPage implements OnInit {
  private readonly destroyRef = inject(DestroyRef);
  private readonly authService = inject(AuthService);
  private readonly messageService = inject(MessageService);
  protected readonly agendamentosService = inject(AgendamentosService);
  protected readonly consultasService = inject(ConsultasService);
  protected readonly anamneseService = inject(AnamneseService);
  protected readonly receituariosService = inject(ReceituariosService);

  readonly agendamentoId = input<string | undefined>(undefined);

  protected readonly activeTab = signal<ConsultaWorkspaceTab>('DIAGNOSTICO');
  protected readonly actionError = signal<string | null>(null);
  protected readonly visitedTabs = signal<ReadonlySet<ConsultaWorkspaceTab>>(
    new Set(['DIAGNOSTICO']),
  );
  protected readonly workspaceView = signal<'CONSULTORIO' | 'REEMISSOES'>('CONSULTORIO');

  protected readonly meusAtendimentos = computed(() => {
    const myId = this.authService.currentUser()?.id;
    if (!myId) return [];

    const relevant = this.agendamentosService
      .agendamentos()
      .filter(
        (ag) => ag.medico_id === myId && ag.status !== 'CANCELADO' && ag.status !== 'FALTA_COBRADA',
      );

    return sortAppointmentsForTimeline(relevant);
  });

  protected readonly historicoAnterior = computed(() => {
    const pacId = this.selectedPacienteId();

    if (!pacId || this.consultasService.loadedHistoricoPacienteId() !== pacId) return [];

    const currentId = this.currentConsulta()?.id;

    return this.consultasService.historicoPaciente().filter((c) => c.id !== currentId);
  });

  protected readonly pendingRenewalsCount = computed(
    () => this.receituariosService.solicitacoesReemissao().length,
  );

  protected readonly currentAnamnese = computed(() => {
    const ag = this.selectedAgendamento();
    if (!ag || this.anamneseService.loadedPacienteId() !== ag.paciente_id) {
      return null;
    }
    return this.anamneseService.currentAnamnese();
  });

  protected readonly selectedAgendamentoId = linkedSignal<
    { queryId: string | undefined; list: Agendamento[] },
    string | null
  >({
    source: () => ({
      queryId: this.agendamentoId(),
      list: this.meusAtendimentos(),
    }),
    computation: (src, previous) => {
      const prevId = previous?.value ?? null;
      const prevQuery = previous?.source.queryId;

      if (
        src.queryId &&
        src.list.some((a) => a.id === src.queryId) &&
        (!prevId || src.queryId !== prevQuery)
      ) {
        return src.queryId;
      }

      if (prevId && src.list.some((a) => a.id === prevId)) {
        return prevId;
      }

      const liveOrReady =
        src.list.find((a) => a.status === 'EM_ATENDIMENTO') ??
        src.list.find((a) => a.status === 'CONFIRMADO') ??
        src.list[0];

      return liveOrReady?.id ?? null;
    },
  });

  protected readonly selectedAgendamento = computed(() => {
    const id = this.selectedAgendamentoId();
    if (!id) return null;

    return this.meusAtendimentos().find((a) => a.id === id) ?? null;
  });

  protected readonly selectedPacienteId = computed(
    () => this.selectedAgendamento()?.paciente_id ?? null,
  );

  protected readonly currentConsulta = computed(() => {
    const selectedId = this.selectedAgendamentoId();
    if (!selectedId || this.consultasService.loadedAgendamentoId() !== selectedId) {
      return null;
    }

    return this.consultasService.currentConsulta();
  });

  protected readonly bannerTipoSanguineo = computed(() => {
    const pacId = this.selectedAgendamento()?.paciente_id;
    if (!pacId || this.anamneseService.loadedPacienteId() !== pacId) return null;

    return this.anamneseService.currentAnamnese()?.tipo_sanguineo ?? null;
  });

  protected readonly bannerAlergias = computed(() => {
    const pacId = this.selectedAgendamento()?.paciente_id;
    if (!pacId || this.anamneseService.loadedPacienteId() !== pacId) return null;

    return this.anamneseService.currentAnamnese()?.alergias ?? null;
  });

  constructor() {
    effect((onCleanup) => {
      const agId = this.selectedAgendamentoId();
      const pacienteId = this.selectedPacienteId();

      untracked(() => {
        this.visitedTabs.set(new Set(['DIAGNOSTICO']));
        this.actionError.set(null);

        if (!agId || !pacienteId) {
          this.consultasService.clearCurrent();
          this.anamneseService.clear();
          return;
        }

        const anamneseSub =
          this.anamneseService.loadedPacienteId() !== pacienteId
            ? this.anamneseService
                .loadByPacienteId(pacienteId)
                .subscribe({ error: () => undefined })
            : null;

        const consultaSub = this.consultasService
          .loadByAgendamentoId(agId)
          .subscribe({ error: () => undefined });

        const historicoSub = this.consultasService
          .loadHistoricoPaciente(pacienteId)
          .subscribe({ error: () => undefined });

        onCleanup(() => {
          anamneseSub?.unsubscribe();
          consultaSub.unsubscribe();
          historicoSub.unsubscribe();
        });
      });
    });
  }

  ngOnInit(): void {
    this.reload();
  }

  protected reload(): void {
    this.agendamentosService
      .loadAgendamentos()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({ error: () => undefined });

    const myId = this.authService.currentUser()?.id;
    if (myId) {
      this.receituariosService
        .loadSolicitacoesReemissaoMedico(myId)
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe({ error: () => undefined });
    }
  }

  protected selectAgendamento(agendamentoId: string): void {
    this.selectedAgendamentoId.set(agendamentoId);
    this.activeTab.set('DIAGNOSTICO');
  }

  protected switchTab(tab: ConsultaWorkspaceTab): void {
    this.activeTab.set(tab);
    this.visitedTabs.update((prev) => {
      if (prev.has(tab)) return prev;
      const next = new Set(prev);
      next.add(tab);

      return next;
    });
  }

  protected onStartConsultation(ag: Agendamento): void {
    this.actionError.set(null);

    this.consultasService
      .iniciarConsulta(ag.id)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.messageService.add({
            severity: 'success',
            summary: 'Atendimento iniciado',
            detail: `${ag.paciente?.nome_completo ?? 'Paciente'} chamado(a) para o consultório.`,
          });
          this.activeTab.set('DIAGNOSTICO');
          this.reload();
        },
        error: (err: unknown) => {
          this.actionError.set(
            err instanceof Error ? err.message : 'Não foi possível iniciar o atendimento.',
          );
        },
      });
  }

  protected onConsultaFinalized(): void {
    this.reload();
  }
}
