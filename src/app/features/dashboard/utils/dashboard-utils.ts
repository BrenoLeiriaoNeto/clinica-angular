import {
  Agendamento,
  AgendamentoStatus,
  getTriagemMeta,
  MedicoResumo,
} from '../../agendamentos/models/agendamento.model';
import {
  CLINIC_SLOT_TEMPLATES,
  isActiveSlotStatus,
  isWeekend,
  toLocalDateKey,
} from '../../agendamentos/utils/agenda-rules';

export type ClinicShiftTone = 'active' | 'break' | 'closed';

export interface ClinicShiftStatus {
  label: string;
  tone: ClinicShiftTone;
  detail: string;
}

export interface DoctorOccupancySummary {
  medico: MedicoResumo;
  ocupados: number;
  totalSlots: number;
  ocupacaoPercent: number;
  emAtendimento: Agendamento | null;
  aguardandoCount: number;
  proximoAgendamento: Agendamento | null;
}

const TIMELINE_STATUS_ORDER: Record<AgendamentoStatus, number> = {
  EM_ATENDIMENTO: 1,
  CONFIRMADO: 2,
  AGENDADO: 3,
  REAGENDAMENTO_SOLICITADO: 4,
  CONCLUIDO: 5,
  CANCELADO: 6,
  FALTA_COBRADA: 7,
};

export function getGreetingByHour(now: Date = new Date()): string {
  const hour = now.getHours();

  if (hour < 12) return 'Bom dia';
  if (hour < 18) return 'Boa tarde';

  return 'Boa noite';
}

export function getFirstName(fullName: string | null | undefined): string {
  const trimmed = fullName?.trim();
  if (!trimmed) return 'Equipe';

  const parts = trimmed.split(/\s+/);
  const first = parts[0] ?? 'Equipe';
  const second = parts[1];

  if ((first === 'Dr.' || first === 'Dra.') && second) {
    return `${first} ${second}`;
  }

  return first;
}

export function getClinicShiftStatus(now: Date = new Date()): ClinicShiftStatus {
  if (isWeekend(now)) {
    return {
      label: 'Fim de semana - Clínica Fechada',
      tone: 'closed',
      detail: 'Expediente retorna no próximo dia útil às 08:00.',
    };
  }

  const totalMinutes = now.getHours() * 60 + now.getMinutes();

  if (totalMinutes < 8 * 60) {
    return {
      label: 'Aguardando abertura',
      tone: 'break',
      detail: 'Turno da manhã inicia às 08:00',
    };
  }

  if (totalMinutes < 12 * 60) {
    return {
      label: 'Turno da Manhã em andamento',
      tone: 'active',
      detail: 'Atendimento matutino das 08:00 às 12:00',
    };
  }

  if (totalMinutes < 13 * 60 + 30) {
    return {
      label: 'Horário de Almoço',
      tone: 'break',
      detail: 'Turno da tarde retoma às 13:30',
    };
  }

  if (totalMinutes < 19 * 60) {
    return {
      label: 'Turno da Tarde em andamento',
      tone: 'active',
      detail: 'Atendimento vespertino das 13:30 às 19:00',
    };
  }

  return {
    label: 'Fim de Expediente',
    tone: 'closed',
    detail: 'Clínica fechada. Retorna no próximo dia útil às 08:00',
  };
}

export function sortAppointmentsForTimeline(items: Agendamento[]): Agendamento[] {
  return [...items].sort((a, b) => {
    const statusDiff = TIMELINE_STATUS_ORDER[a.status] - TIMELINE_STATUS_ORDER[b.status];
    if (statusDiff !== 0) return statusDiff;

    if (a.status === 'CONFIRMADO' && b.status === 'CONFIRMADO') {
      const prioA = getTriagemMeta(a.classificacao_triagem)?.prioridade ?? 99;
      const prioB = getTriagemMeta(b.classificacao_triagem)?.prioridade ?? 99;

      if (prioA !== prioB) return prioA - prioB;
    }

    return new Date(a.data_hora_inicio).getTime() - new Date(b.data_hora_inicio).getTime();
  });
}

export function isHighPriorityTriage(ag: Agendamento): boolean {
  return ag.classificacao_triagem === 'EMERGENCIA' || ag.classificacao_triagem === 'MUITO_URGENTE';
}

export function buildDoctorOccupancySummaries(
  medicos: MedicoResumo[],
  agendamentos: Agendamento[],
  now: Date = new Date(),
): DoctorOccupancySummary[] {
  const todayKey = toLocalDateKey(now);
  const totalSlots = CLINIC_SLOT_TEMPLATES.length;

  return medicos.map((medico) => {
    const dayItems = agendamentos.filter(
      (ag) =>
        ag.medico_id === medico.id &&
        isActiveSlotStatus(ag.status) &&
        toLocalDateKey(new Date(ag.data_hora_inicio)) === todayKey,
    );

    const ordered = sortAppointmentsForTimeline(dayItems);
    const emAtendimento = ordered.find((ag) => ag.status === 'EM_ATENDIMENTO') ?? null;
    const confirmados = ordered.filter((ag) => ag.status === 'CONFIRMADO');
    const proximoAgendamento =
      confirmados[0] ??
      ordered.find((ag) => ag.status === 'AGENDADO' || ag.status === 'REAGENDAMENTO_SOLICITADO') ??
      null;

    const ocupados = dayItems.length;
    const ocupacaoPercent =
      totalSlots > 0 ? Math.min(100, Math.round((ocupados / totalSlots) * 100)) : 0;

    return {
      medico,
      ocupados,
      totalSlots,
      ocupacaoPercent,
      emAtendimento,
      aguardandoCount: confirmados.length,
      proximoAgendamento,
    };
  });
}
