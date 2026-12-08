import { EstoqueStatus } from '../../estoque/models/estoque.model';

export type ReceituarioStatus =
  'ATIVO' | 'VENCIDO' | 'REEMISSAO_SOLICITADA' | 'REEMITIDO' | 'RECUSADO';

export interface ReceituarioItemMedicamentoResumo {
  id: string;
  codigo_sku: string;
  nome: string;
  principio_ativo: string;
  unidade_medida: string;
  quantidade_atual: number;
  status: EstoqueStatus;
  ativo: boolean;
}

export interface ReceituarioItem {
  id: string;
  receituario_id: string;
  medicamento_id: string | null;
  medicamento_nome: string;
  dosagem: string;
  frequencia: string;
  duracao_dias: number;
  instrucoes: string | null;
  medicamento?: ReceituarioItemMedicamentoResumo | null;
}

export interface Receituario {
  id: string;
  consulta_id: string;
  paciente_id: string;
  medico_id: string;
  emitido_em: string;
  validade_ate: string;
  status: ReceituarioStatus;
  motivo_solicitacao_paciente: string | null;
  justificativa_medico: string | null;
  liberado_retroativamente_em: string | null;
  observacoes_gerais?: string | null;
  medico?: {
    id: string;
    nome_completo: string;
    especialidade: string | null;
    documento: string | null;
  } | null;
  itens?: ReceituarioItem[];
}

export interface ReceituarioItemDraft {
  localId: string;
  medicamento_id: string | null;
  medicamento_nome: string;
  dosagem: string;
  frequencia: string;
  duracao_dias: number;
  instrucoes: string | null;
  estoqueResumo?: {
    quantidade_atual: number;
    status: EstoqueStatus;
    unidade_medida: string;
  } | null;
}

export interface ReceituarioItemFormModel {
  medicamento_nome: string;
  dosagem: string;
  frequencia: string;
  duracao_dias: number;
  instrucoes: string;
}

export const RECEITUARIO_VALIDADE_OPTIONS = [10, 30, 60, 90] as const;

export function inferValidadeDias(emitidoEm: string, validadeAte: string): number {
  const start = new Date(emitidoEm).getTime();
  const end = new Date(validadeAte).getTime();
  if (Number.isNaN(start) || Number.isNaN(end) || end <= start) return 30;

  const days = Math.round((end - start) / 86_400_000);
  if ((RECEITUARIO_VALIDADE_OPTIONS as readonly number[]).includes(days)) {
    return days;
  }
  return 30;
}

export interface ReceituarioDetalhado extends Receituario {
  paciente?: {
    id: string;
    nome_completo: string;
    documento: string | null;
  } | null;
  consulta?: {
    id: string;
    diagnostico: string | null;
    cid_codigo: string | null;
    finalizada_em: string | null;
  } | null;
}

export function getEffectiveReceituarioStatus(
  rec: Pick<Receituario, 'status' | 'validade_ate'>,
  now: Date = new Date(),
): ReceituarioStatus {
  if (rec.status === 'ATIVO' || rec.status === 'REEMITIDO') {
    const validadeMs = new Date(rec.validade_ate).getTime();

    if (!Number.isNaN(validadeMs) && validadeMs < now.getTime()) {
      return 'VENCIDO';
    }
  }
  return rec.status;
}

export function canRequestReceituarioRenewal(
  rec: Pick<Receituario, 'status' | 'validade_ate'>,
  now: Date = new Date(),
): boolean {
  return getEffectiveReceituarioStatus(rec, now) === 'VENCIDO';
}

export function isReceituarioValidForUse(
  rec: Pick<Receituario, 'status' | 'validade_ate'>,
  now: Date = new Date(),
): boolean {
  const effective = getEffectiveReceituarioStatus(rec, now);

  return effective === 'ATIVO' || effective === 'REEMITIDO';
}
