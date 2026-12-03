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
import { Subscription } from 'rxjs';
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

  private consultaSub: Subscription | null = null;
  private historicoSub: Subscription | null = null;
  private anamneseSub: Subscription | null = null;

  readonly agendamentoId = input<string | undefined>(undefined);

  protected readonly activeTab = signal<ConsultaWorkspaceTab>('DIAGNOSTICO');
  protected readonly actionError = signal<string | null>(null);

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

  protected readonly historicoAnterior = computed(() => {
    const currentId = this.currentConsulta()?.id;

    return this.consultasService.historicoPaciente().filter((c) => c.id !== currentId);
  });

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.anamneseSub?.unsubscribe();
      this.consultaSub?.unsubscribe();
      this.historicoSub?.unsubscribe();
    });

    effect(() => {
      const agId = this.selectedAgendamentoId();
      const pacienteId = this.selectedPacienteId();

      untracked(() => {
        this.actionError.set(null);
        this.anamneseSub?.unsubscribe();
        this.consultaSub?.unsubscribe();
        this.historicoSub?.unsubscribe();

        if (!agId || !pacienteId) {
          this.consultasService.clearCurrent();
          this.anamneseService.clear();
          return;
        }

        if (this.anamneseService.loadedPacienteId() !== pacienteId) {
          this.anamneseSub = this.anamneseService
            .loadByPacienteId(pacienteId)
            .subscribe({ error: () => undefined });
        }

        this.consultaSub = this.consultasService
          .loadByAgendamentoId(agId)
          .subscribe({ error: () => undefined });

        this.historicoSub = this.consultasService
          .loadHistoricoPaciente(pacienteId)
          .subscribe({ error: () => undefined });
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
  }

  protected selectAgendamento(agendamentoId: string): void {
    this.selectedAgendamentoId.set(agendamentoId);
    this.activeTab.set('DIAGNOSTICO');
  }

  protected switchTab(tab: ConsultaWorkspaceTab): void {
    this.activeTab.set(tab);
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
