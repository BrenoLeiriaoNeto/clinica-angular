export interface Paciente {
  id: string;
  email: string;
  nome_completo: string;
  role: 'PACIENTE';
  documento: string | null;
  data_nascimento: string | null;
  telefone: string | null;
  ativo: boolean;
  criado_em: string;
  atualizado_em: string;
}

export interface PacienteAgendamentoResumo {
  id: string;
  paciente_id: string;
  medico_id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  status: string;
  observacoes: string | null;
  motivo_alteracao?: string | null;
  cobrar_taxa_cancelamento?: boolean;
  atualizado_em?: string;
  medico?: {
    id: string;
    nome_completo: string;
    especialidade: string | null;
  } | null;
  atualizado_por?: {
    id: string;
    nome_completo: string;
    role: string;
  } | null;
}
