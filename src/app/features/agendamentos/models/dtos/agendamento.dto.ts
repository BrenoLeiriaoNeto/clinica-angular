import { TriagemNivel } from '../agendamento.model';

export interface CreateAgendamentoDto {
  paciente_id: string;
  medico_id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  observacoes: string;
}

export interface TriagemDto {
  classificacao_triagem: TriagemNivel;
  notas_triagem: string;
}

export interface ReagendarAgendamentoDto {
  medico_id: string;
  data_hora_inicio: string;
  data_hora_fim: string;
  motivo_alteracao: string;
}

export interface SolicitarReagendamentoDto {
  motivo_alteracao: string;
  horario_sugerido_paciente: string | null;
}
