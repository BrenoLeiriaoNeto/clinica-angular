export const PEDIDOS_SELECT =
  '*,medicamento:medicamentos(id,codigo_sku,nome,unidade_medida,quantidade_atual,estoque_minimo),solicitante:perfis!medico_solicitante_id(id,nome_completo,role),gerente:perfis!gerente_responsavel_id(id,nome_completo)';

export const MOVIMENTACOES_SELECT =
  '*,medicamento:medicamentos(id,codigo_sku,nome,unidade_medida),gerente:perfis!gerente_responsavel_id(id,nome_completo),medico:perfis!medico_solicitante_id(id,nome_completo)';

export const PACIENTE_AGENDAMENTOS_SELECT =
  'id,paciente_id,medico_id,data_hora_inicio,data_hora_fim,status,observacoes,motivo_alteracao,cobrar_taxa_cancelamento,atualizado_em,medico:perfis!medico_id(id,nome_completo,especialidade),atualizado_por:perfis!atualizado_por_id(id,nome_completo,role)';

export const AGENDAMENTOS_SELECT =
  '*,paciente:perfis!paciente_id(id,nome_completo,email,documento,telefone,data_nascimento),medico:perfis!medico_id(id,nome_completo,especialidade,documento),atualizado_por:perfis!atualizado_por_id(id,nome_completo,role)';

export const ANAMNESE_SELECT =
  '*,atualizado_por:perfis!atualizado_por_id(id,nome_completo,especialidade)';

export const CONSULTA_SELECT =
  '*,medico:perfis!medico_id(id,nome_completo,especialidade,documento)';

export const RECEITUARIO_SELECT =
  '*,medico:perfis!medico_id(id,nome_completo,especialidade,documento),itens:receituario_itens(id,receituario_id,medicamento_id,medicamento_nome,dosagem,frequencia,duracao_dias,instrucoes,medicamento:medicamentos(id,codigo_sku,nome,principio_ativo,unidade_medida,quantidade_atual,status,ativo))';

export const PORTAL_RECEITUARIO_RESUMO_SELECT = 'id,consulta_id,emitido_em,validade_ate,status';

export const PORTAL_RECEITUARIO_DETALHE_SELECT =
  '*,medico:perfis!medico_id(id,nome_completo,especialidade,documento),consulta:consultas!consulta_id(id,diagnostico,cid_codigo,finalizada_em),itens:receituario_itens(id,receituario_id,medicamento_id,medicamento_nome,dosagem,frequencia,duracao_dias,instrucoes)';

export const RECEITUARIO_REEMISSAO_SELECT =
  '*,paciente:perfis!paciente_id(id,nome_completo,documento),medico:perfis!medico_id(id,nome_completo,especialidade,documento),consulta:consultas!consulta_id(id,diagnostico,cid_codigo,finalizada_em),itens:receituario_itens(id,receituario_id,medicamento_id,medicamento_nome,dosagem,frequencia,duracao_dias,instrucoes)';
