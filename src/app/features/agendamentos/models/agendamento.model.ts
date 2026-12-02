export type AgendamentoStatus =
  | 'AGENDADO'
  | 'CONFIRMADO'
  | 'EM_ATENDIMENTO'
  | 'CONCLUIDO'
  | 'CANCELADO'
  | 'FALTA_COBRADA'
  | 'REAGENDAMENTO_SOLICITADO';

export type TriagemNivel =
  'EMERGENCIA' | 'MUITO_URGENTE' | 'URGENTE' | 'POUCO_URGENTE' | 'NAO_URGENTE';

export type AgendaTurno = 'MANHA' | 'TARDE';

export type AgendaSlotState =
  'DISPONIVEL' | 'OCUPADO' | 'INDISPONIVEL_ANTECEDENCIA' | 'FIM_DE_SEMANA';

export interface MedicoResumo {
  id: string;
  nome_completo: string;
  especialidade: string | null;
  documento: string | null;
  ativo: boolean;
}

export interface Agendamento {
  id: string;
  paciente_id: string;
  medico_id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: AgendamentoStatus;
  motivo_alteracao: string | null;
  horario_sugerido_paciente: string | null;
  cobrar_taxa_cancelamento: boolean;
  observacoes: string | null;
  classificacao_triagem: TriagemNivel | null;
  notas_triagem: string | null;
  criado_em: string;
  atualizado_em: string;
  atualizado_por_id?: string | null;
  atualizado_por?: {
    id: string;
    nome_completo: string;
    role: string;
  } | null;
  paciente?: {
    id: string;
    nome_completo: string;
    email: string;
    documento: string | null;
    telefone: string | null;
    data_nascimento: string | null;
  } | null;
  medico?: {
    id: string;
    nome_completo: string;
    especialidade: string | null;
    documento: string | null;
  } | null;
}

export interface AgendaSlot {
  key: string;
  turno: AgendaTurno;
  horaInicio: string;
  horaFim: string;
  inicioIso: string;
  fimIso: string;
  state: AgendaSlotState;
  agendamento: Agendamento | null;
  historicoCancelados: Agendamento[];
  motivoIndisponibilidade: string | null;
}

export interface TriagemMeta {
  nivel: TriagemNivel;
  label: string;
  prioridade: number;
  cssClass: string;
}

export const TRIAGEM_OPTIONS: TriagemMeta[] = [
  {
    nivel: 'EMERGENCIA',
    label: 'Emergência (Vermelho)',
    prioridade: 1,
    cssClass: 'triage-pill--emergency',
  },
  {
    nivel: 'MUITO_URGENTE',
    label: 'Muito Urgente (Laranja)',
    prioridade: 2,
    cssClass: 'triage-pill--very-urgent',
  },
  {
    nivel: 'URGENTE',
    label: 'Urgente (Amarelo)',
    prioridade: 3,
    cssClass: 'triage-pill--urgent',
  },
  {
    nivel: 'POUCO_URGENTE',
    label: 'Pouco Urgente (Verde)',
    prioridade: 4,
    cssClass: 'triage-pill--standard',
  },
  {
    nivel: 'NAO_URGENTE',
    label: 'Não Urgente (Azul)',
    prioridade: 5,
    cssClass: 'triage-pill--non-urgent',
  },
];

export function getTriagemMeta(nivel: TriagemNivel | null | undefined): TriagemMeta | null {
  if (!nivel) return null;
  return TRIAGEM_OPTIONS.find((item) => item.nivel === nivel) ?? null;
}
