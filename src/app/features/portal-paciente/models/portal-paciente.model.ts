import { Agendamento } from '../../agendamentos/models/agendamento.model';
import { Consulta } from '../../consultas/models/consulta.model';
import { ReceituarioStatus } from '../../consultas/models/receituario.model';

export interface MedicoVitrine {
  id: string;
  nome_completo: string;
  especialidade: string | null;
  documento: string | null;
}

export interface HorarioOcupadoSlot {
  data_hora_inicio: string;
  data_hora_fim: string;
}

export interface PortalReceituarioResumo {
  id: string;
  consulta_id: string;
  emitido_em: string;
  validade_ate: string;
  status: ReceituarioStatus;
}

export interface PortalConsultaHistoricoItem {
  agendamento: Agendamento;
  consulta: Consulta | null;
}

export interface PacienteAgendarFormModel {
  medico_id: string;
  data: string;
  hora_inicio: string;
  observacoes: string;
}

export interface PacienteReagendarFormModel {
  data: string;
  hora_inicio: string;
  motivo_alteracao: string;
}

export interface PacienteCancelarFormModel {
  motivo_alteracao: string;
}

export interface PatientTimeOption {
  horaInicio: string;
  horaFim: string;
  turno: 'MANHA' | 'TARDE';
}
