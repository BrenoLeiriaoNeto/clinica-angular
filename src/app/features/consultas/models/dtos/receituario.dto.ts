export interface SalvarReceituarioItemDto {
  medicamento_id: string | null;
  medicamento_nome: string;
  dosagem: string;
  frequencia: string;
  duracao_dias: number;
  instrucoes: string | null;
}

export interface SalvarReceituarioDto {
  consulta_id: string;
  validade_dias: number;
  observacoes_gerais: string | null;
  itens: SalvarReceituarioItemDto[];
}
