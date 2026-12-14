-- ============================================================================
-- MEDICORE ERP - SCRIPT DE INICIALIZAÇÃO IDEMPOTENTE (POSTGRESQL / SUPABASE)
-- ============================================================================

-- 1. EXTENSÕES NECESSÁRIAS PARA HASH DE SENHA NO SEED DE USUÁRIOS
CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 2. ENUMS IDEMPOTENTES (DOMÍNIO DA CLÍNICA)
DO $$ BEGIN
CREATE TYPE public.user_role AS ENUM (
    'PACIENTE',
    'RECEPCIONISTA',
    'GERENTE_ESTOQUE',
    'MEDICO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.agendamento_status AS ENUM (
    'AGENDADO',
    'CONFIRMADO',
    'EM_ATENDIMENTO',
    'CONCLUIDO',
    'CANCELADO',
    'FALTA_COBRADA',
    'REAGENDAMENTO_SOLICITADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.estoque_status AS ENUM (
    'NORMAL',
    'REPOSICAO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.tipo_movimentacao AS ENUM (
    'ENTRADA',
    'SAIDA',
    'AJUSTE'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.pedido_status AS ENUM (
    'PENDENTE',
    'APROVADO',
    'RECEBIDO',
    'CANCELADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.receituario_status AS ENUM (
    'ATIVO',
    'VENCIDO',
    'REEMISSAO_SOLICITADA',
    'REEMITIDO',
    'RECUSADO'
  );
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
CREATE TYPE public.triagem_nivel AS ENUM (
  'EMERGENCIA',
  'MUITO_URGENTE',
  'URGENTE',
  'POUCO_URGENTE',
  'NAO_URGENTE'
);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

-- ============================================================================
-- 3. TABELAS PRINCIPAIS (IF NOT EXISTS)
-- ============================================================================

-- 3.1 Perfis (Pacientes, Médicos, Recepcionistas e Gerentes de Estoque)
CREATE TABLE IF NOT EXISTS public.perfis (
                                           id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE NOT NULL,
  nome_completo TEXT NOT NULL,
  role public.user_role NOT NULL DEFAULT 'PACIENTE',
  documento TEXT, -- CPF para paciente, CRM para médico ou matrícula
  especialidade TEXT, -- Preenchido quando role = 'MEDICO'
  telefone TEXT,
  ativo BOOLEAN NOT NULL DEFAULT TRUE,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  data_nascimento DATE
  );

-- 3.2 Medicamentos & Controle de Estoque
CREATE TABLE IF NOT EXISTS public.medicamentos (
                                                 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo_sku TEXT UNIQUE NOT NULL,
  nome TEXT NOT NULL,
  principio_ativo TEXT NOT NULL,
  unidade_medida TEXT NOT NULL DEFAULT 'Caixa',
  quantidade_atual INTEGER NOT NULL DEFAULT 0 CHECK (quantidade_atual >= 0),
  estoque_minimo INTEGER NOT NULL DEFAULT 50,
  status public.estoque_status NOT NULL DEFAULT 'NORMAL',
  ativo BOOLEAN NOT NULL DEFAULT TRUE, -- Soft delete para manter logs históricos
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

-- 3.3 Pedidos de Compra / Solicitação de Reestoque
CREATE TABLE IF NOT EXISTS public.pedidos_estoque (
                                                    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicamento_id UUID NOT NULL REFERENCES public.medicamentos(id),
  quantidade_solicitada INTEGER NOT NULL CHECK (quantidade_solicitada > 0),
  status public.pedido_status NOT NULL DEFAULT 'PENDENTE',
  medico_solicitante_id UUID REFERENCES public.perfis(id),
  gerente_responsavel_id UUID REFERENCES public.perfis(id),
  justificativa TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

-- 3.4 Auditoria Imutável de Movimentações de Estoque
CREATE TABLE IF NOT EXISTS public.estoque_movimentacoes (
                                                          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  medicamento_id UUID NOT NULL REFERENCES public.medicamentos(id),
  tipo public.tipo_movimentacao NOT NULL,
  quantidade_anterior INTEGER NOT NULL,
  quantidade_movimentada INTEGER NOT NULL,
  quantidade_posterior INTEGER NOT NULL,
  gerente_responsavel_id UUID NOT NULL REFERENCES public.perfis(id),
  medico_solicitante_id UUID REFERENCES public.perfis(id),
  observacao TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

-- 3.5 Agendamentos (Agenda Médica e Fluxo de Reagendamento)
CREATE TABLE IF NOT EXISTS public.agendamentos (
                                                 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id UUID NOT NULL REFERENCES public.perfis(id),
  medico_id UUID NOT NULL REFERENCES public.perfis(id),
  data_hora_inicio TIMESTAMPTZ NOT NULL,
  data_hora_fim TIMESTAMPTZ NOT NULL,
  status public.agendamento_status NOT NULL DEFAULT 'AGENDADO',
  motivo_alteracao TEXT,
  horario_sugerido_paciente TIMESTAMPTZ,
  cobrar_taxa_cancelamento BOOLEAN NOT NULL DEFAULT FALSE,
  observacoes TEXT,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chk_horario_valido CHECK (data_hora_fim > data_hora_inicio)
  );

ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS classificacao_triagem public.triagem_nivel,
  ADD COLUMN IF NOT EXISTS notas_triagem TEXT,
  ADD COLUMN IF NOT EXISTS atualizado_por_id UUID REFERENCES public.perfis(id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_agendamentos_medico_horario_ativo
  ON public.agendamentos (medico_id, data_hora_inicio)
  WHERE status NOT IN ('CANCELADO', 'FALTA_COBRADA');

-- 3.6 Consultas e Diagnósticos Clínicos
CREATE TABLE IF NOT EXISTS public.consultas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agendamento_id UUID NOT NULL UNIQUE REFERENCES public.agendamentos(id) ON DELETE CASCADE,
  paciente_id UUID NOT NULL REFERENCES public.perfis(id),
  medico_id UUID NOT NULL REFERENCES public.perfis(id),
  queixa_evolucao TEXT,
  diagnostico TEXT,
  cid_codigo TEXT,
  conduta_orientacoes TEXT,
  iniciada_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finalizada_em TIMESTAMPTZ,
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
  );

  CREATE INDEX IF NOT EXISTS idx_consultas_paciente_finalizada
  ON public.consultas (paciente_id, finalizada_em DESC);


-- 3.7 Receituários (Com Trava de Validade e Fluxo Retroativo)
CREATE TABLE IF NOT EXISTS public.receituarios (
                                                 id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  consulta_id UUID NOT NULL REFERENCES public.consultas(id),
  paciente_id UUID NOT NULL REFERENCES public.perfis(id),
  medico_id UUID NOT NULL REFERENCES public.perfis(id),
  emitido_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  validade_ate TIMESTAMPTZ NOT NULL,
  status public.receituario_status NOT NULL DEFAULT 'ATIVO',
  motivo_solicitacao_paciente TEXT,
  justificativa_medico TEXT,
  liberado_retroativamente_em TIMESTAMPTZ
  );

ALTER TABLE public.receituarios
  ADD COLUMN IF NOT EXISTS observacoes_gerais TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS uq_receituarios_consulta_id
  ON public.receituarios (consulta_id);

-- 3.8 Itens Prescritos no Receituário
CREATE TABLE IF NOT EXISTS public.receituario_itens (
                                                      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  receituario_id UUID NOT NULL REFERENCES public.receituarios(id) ON DELETE CASCADE,
  medicamento_id UUID NOT NULL REFERENCES public.medicamentos(id),
  dosagem TEXT NOT NULL,
  frequencia TEXT NOT NULL,
  duracao_dias INTEGER NOT NULL CHECK (duracao_dias > 0),
  instrucoes TEXT
  );

ALTER TABLE public.receituario_itens
  ALTER COLUMN medicamento_id DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS medicamento_nome TEXT;

UPDATE public.receituario_itens ri
SET medicamento_nome = m.nome
FROM public.medicamentos m
WHERE ri.medicamento_id = m.id
  AND ri.medicamento_nome IS NULL;

UPDATE public.receituario_itens
SET medicamento_nome = 'Medicamento prescrito'
WHERE medicamento_nome IS NULL;

ALTER TABLE public.receituario_itens
  ALTER COLUMN medicamento_nome SET NOT NULL;

-- 3.9 Anamnese (Ficha clínica viva - 1 registro atualizável por paciente)
CREATE TABLE IF NOT EXISTS public.anamneses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id UUID NOT NULL UNIQUE REFERENCES public.perfis(id) ON DELETE CASCADE,
  tipo_sanguineo TEXT CHECK (
    tipo_sanguineo IS NULL
    OR tipo_sanguineo IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-')
  ),
  alergias TEXT,
  condicoes_cronicas TEXT,
  medicacoes_uso_continuo TEXT,
  cirurgias_previas TEXT,
  historico_familiar TEXT,
  observacoes_gerais TEXT,
  atualizado_por_id UUID REFERENCES public.perfis(id),
  criado_em TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  atualizado_em TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ============================================================================
-- 4. TRIGGERS DE INTEGRIDADE E FUNÇÕES ATÔMICAS DE ESTOQUE
-- ============================================================================

-- 4.1 Atualiza status NORMAL/REPOSICAO automaticamente
CREATE OR REPLACE FUNCTION public.fn_atualizar_status_estoque()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.quantidade_atual < NEW.estoque_minimo THEN
    NEW.status := 'REPOSICAO';
ELSE
    NEW.status := 'NORMAL';
END IF;
  NEW.atualizado_em := NOW();
RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_medicamentos_status_estoque ON public.medicamentos;
CREATE TRIGGER trg_medicamentos_status_estoque
  BEFORE INSERT OR UPDATE OF quantidade_atual, estoque_minimo
                   ON public.medicamentos
                     FOR EACH ROW
                     EXECUTE FUNCTION public.fn_atualizar_status_estoque();

-- 4.2 Impede escalada de privilégio bloqueando alteração de role via PostgREST
CREATE OR REPLACE FUNCTION public.fn_proteger_role_perfil()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.role IS DISTINCT FROM OLD.role AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Alteração de papel (role) não é permitida pela API cliente.';
END IF;
  IF NEW.data_nascimento IS NOT NULL
    AND (NEW.data_nascimento > CURRENT_DATE OR NEW.data_nascimento < DATE '1900-01-01') THEN
    RAISE EXCEPTION 'Data de nascimento inválida.';
END IF;
  NEW.atualizado_em := NOW();
RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_perfis_proteger_role ON public.perfis;
CREATE TRIGGER trg_perfis_proteger_role
  BEFORE UPDATE ON public.perfis
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_proteger_role_perfil();

-- 4.3 Impede alteração direta de saldo fora da RPC atômica
CREATE OR REPLACE FUNCTION public.fn_proteger_saldo_medicamento()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.quantidade_atual IS DISTINCT FROM OLD.quantidade_atual
     AND COALESCE(current_setting('app.in_stock_rpc', true), 'false') <> 'true'
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'O saldo de estoque deve ser alterado exclusivamente via registrar_movimentacao_estoque.';
END IF;
RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_medicamentos_proteger_saldo ON public.medicamentos;
CREATE TRIGGER trg_medicamentos_proteger_saldo
  BEFORE UPDATE OF quantidade_atual ON public.medicamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_proteger_saldo_medicamento();

-- 4.4 Impede marcar pedido como RECEBIDO fora da RPC atômica
CREATE OR REPLACE FUNCTION public.fn_proteger_recebimento_pedido()
RETURNS TRIGGER AS $$
BEGIN
  IF (NEW.medicamento_id IS DISTINCT FROM OLD.medicamento_id
      OR NEW.quantidade_solicitada IS DISTINCT FROM OLD.quantidade_solicitada
      OR NEW.medico_solicitante_id IS DISTINCT FROM OLD.medico_solicitante_id
      OR NEW.justificativa IS DISTINCT FROM OLD.justificativa)
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'Os dados originais do pedido não podem ser alterados.';
END IF;

  IF NEW.status = 'RECEBIDO'
     AND OLD.status IS DISTINCT FROM 'RECEBIDO'
     AND COALESCE(current_setting('app.in_stock_rpc', true), 'false') <> 'true'
     AND current_user NOT IN ('postgres', 'service_role') THEN
    RAISE EXCEPTION 'O recebimento de pedido deve ser processado via receber_pedido_estoque.';
END IF;
RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_pedidos_proteger_recebimento ON public.pedidos_estoque;
CREATE TRIGGER trg_pedidos_proteger_recebimento
  BEFORE UPDATE ON public.pedidos_estoque
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_proteger_recebimento_pedido();

-- 4.5 Helper seguro de role baseado em public.perfis
CREATE OR REPLACE FUNCTION public.current_app_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
SELECT COALESCE(
         (SELECT role::text FROM public.perfis WHERE id = auth.uid()),
         'ANON'
       );
$$;

-- 4.6 RPC Atômica: Movimentação de Estoque + Auditoria Imutável
CREATE OR REPLACE FUNCTION public.registrar_movimentacao_estoque(
  p_medicamento_id UUID,
  p_tipo public.tipo_movimentacao,
  p_quantidade INTEGER,
  p_observacao TEXT DEFAULT NULL,
  p_medico_solicitante_id UUID DEFAULT NULL
)
RETURNS public.medicamentos
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
v_user_id UUID := auth.uid();
  v_med public.medicamentos;
  v_anterior INTEGER;
  v_posterior INTEGER;
  v_movimentada INTEGER;
BEGIN
  IF v_user_id IS NULL OR public.current_app_role() <> 'GERENTE_ESTOQUE' THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Gerente de Estoque pode movimentar saldo.';
END IF;

SELECT * INTO v_med
FROM public.medicamentos
WHERE id = p_medicamento_id
  FOR UPDATE;

IF NOT FOUND THEN
    RAISE EXCEPTION 'Medicamento não encontrado.';
END IF;

IF NOT v_med.ativo THEN
  RAISE EXCEPTION 'Não é possível movimentar saldo de um medicamento descontinuado';
END IF;

  v_anterior := v_med.quantidade_atual;

  IF p_tipo = 'ENTRADA' THEN
    IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
      RAISE EXCEPTION 'A quantidade de entrada deve ser maior que zero.';
END IF;
    v_posterior := v_anterior + p_quantidade;
    v_movimentada := p_quantidade;
  ELSIF p_tipo = 'SAIDA' THEN
    IF p_quantidade IS NULL OR p_quantidade <= 0 THEN
      RAISE EXCEPTION 'A quantidade de saída deve ser maior que zero.';
END IF;
    IF p_quantidade > v_anterior THEN
      RAISE EXCEPTION 'Saldo insuficiente em estoque para esta saída.';
END IF;
    v_posterior := v_anterior - p_quantidade;
    v_movimentada := p_quantidade;
ELSE
    IF p_quantidade IS NULL OR p_quantidade < 0 THEN
      RAISE EXCEPTION 'O saldo ajustado não pode ser negativo.';
END IF;
    v_posterior := p_quantidade;
    v_movimentada := ABS(v_posterior - v_anterior);
END IF;

  PERFORM set_config('app.in_stock_rpc', 'true', true);

UPDATE public.medicamentos
SET quantidade_atual = v_posterior
WHERE id = p_medicamento_id
  RETURNING * INTO v_med;

INSERT INTO public.estoque_movimentacoes (
  medicamento_id,
  tipo,
  quantidade_anterior,
  quantidade_movimentada,
  quantidade_posterior,
  gerente_responsavel_id,
  medico_solicitante_id,
  observacao
) VALUES (
           p_medicamento_id,
           p_tipo,
           v_anterior,
           v_movimentada,
           v_posterior,
           v_user_id,
           p_medico_solicitante_id,
           NULLIF(TRIM(COALESCE(p_observacao, '')), '')
         );

RETURN v_med;
END;
$$;

-- 4.7 RPC Atômica: Recebimento de Pedido + Entrada em Estoque
CREATE OR REPLACE FUNCTION public.receber_pedido_estoque(
  p_pedido_id UUID
)
RETURNS public.pedidos_estoque
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
v_user_id UUID := auth.uid();
  v_pedido public.pedidos_estoque;
BEGIN
  IF v_user_id IS NULL OR public.current_app_role() <> 'GERENTE_ESTOQUE' THEN
    RAISE EXCEPTION 'Acesso negado: apenas o Gerente de Estoque pode receber pedidos.';
END IF;

SELECT * INTO v_pedido
FROM public.pedidos_estoque
WHERE id = p_pedido_id
  FOR UPDATE;

IF NOT FOUND THEN
    RAISE EXCEPTION 'Pedido de estoque não encontrado.';
END IF;

  IF v_pedido.status NOT IN ('PENDENTE', 'APROVADO') THEN
    RAISE EXCEPTION 'Apenas pedidos pendentes ou aprovados podem ser marcados como recebidos.';
END IF;

  PERFORM set_config('app.in_stock_rpc', 'true', true);

UPDATE public.pedidos_estoque
SET status = 'RECEBIDO',
    gerente_responsavel_id = v_user_id,
    atualizado_em = NOW()
WHERE id = p_pedido_id
  RETURNING * INTO v_pedido;

PERFORM public.registrar_movimentacao_estoque(
    v_pedido.medicamento_id,
    'ENTRADA',
    v_pedido.quantidade_solicitada,
    'Recebimento do pedido #' || LEFT(v_pedido.id::text, 8),
    v_pedido.medico_solicitante_id
  );

RETURN v_pedido;
END;
$$;

-- 4.8 Trigger: registra entrada inicial na auditoria ao cadastrar medicamento com saldo > 0
CREATE OR REPLACE FUNCTION public.fn_auditar_saldo_inicial_medicamento()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.quantidade_atual > 0 AND auth.uid() IS NOT NULL THEN
    INSERT INTO public.estoque_movimentacoes (
      medicamento_id,
      tipo,
      quantidade_anterior,
      quantidade_movimentada,
      quantidade_posterior,
      gerente_responsavel_id,
      observacao
    ) VALUES (
      NEW.id,
      'ENTRADA',
      0,
      NEW.quantidade_atual,
      NEW.quantidade_atual,
      auth.uid(),
      'Saldo inicial cadastrado no catálogo'
    );
END IF;
RETURN NEW;
END;
$$;

-- 4.9 RPC Atômica: Cadastro de Paciente pela Recepção (auth.users + auth.identities + public.perfis)
CREATE OR REPLACE FUNCTION public.cadastrar_paciente(
  p_nome_completo TEXT,
  p_email TEXT,
  p_documento TEXT DEFAULT NULL,
  p_data_nascimento DATE DEFAULT NULL,
  p_telefone TEXT DEFAULT NULL,
  p_senha_inicial TEXT DEFAULT 'Clinica@2026'
)
RETURNS public.perfis
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, extensions
AS $$
DECLARE
  v_user_id UUID := gen_random_uuid();
  v_email TEXT := LOWER(TRIM(COALESCE(p_email, '')));
  v_nome TEXT := TRIM(COALESCE(p_nome_completo, ''));
  v_documento TEXT := NULLIF(TRIM(COALESCE(p_documento, '')), '');
  v_telefone TEXT := NULLIF(TRIM(COALESCE(p_telefone, '')), '');
  v_senha TEXT := COALESCE(NULLIF(TRIM(COALESCE(p_senha_inicial, '')), ''), 'Clinica@2026');
  v_perfil public.perfis;
BEGIN
  IF auth.uid() IS NULL OR public.current_app_role() <> 'RECEPCIONISTA' THEN
    RAISE EXCEPTION 'Acesso negado: apenas a Recepção pode cadastrar pacientes.';
  END IF;

  IF LENGTH(v_nome) < 3 THEN
    RAISE EXCEPTION 'Informe o nome completo do paciente (mínimo 3 caracteres).';
  END IF;

  IF v_email = '' OR v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' THEN
    RAISE EXCEPTION 'Informe um endereço de e-mail válido.';
  END IF;

  IF p_data_nascimento IS NOT NULL
     AND (p_data_nascimento > CURRENT_DATE OR p_data_nascimento < DATE '1900-01-01') THEN
    RAISE EXCEPTION 'Informe uma data de nascimento válida (não pode ser futura).';
  END IF;

  IF LENGTH(v_senha) < 6 THEN
    RAISE EXCEPTION 'A senha inicial deve ter no mínimo 6 caracteres.';
  END IF;

  IF EXISTS (SELECT 1 FROM auth.users WHERE LOWER(email) = v_email)
     OR EXISTS (SELECT 1 FROM public.perfis WHERE LOWER(email) = v_email) THEN
    RAISE EXCEPTION 'Já existe um cadastro registrado com este e-mail.';
  END IF;

  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change
  ) VALUES (
    '00000000-0000-0000-0000-000000000000',
    v_user_id,
    'authenticated',
    'authenticated',
    v_email,
    crypt(v_senha, gen_salt('bf')),
    NOW(),
    '{"provider":"email","providers":["email"]}'::jsonb,
    jsonb_build_object(
      'full_name', v_nome,
      'role', 'PACIENTE',
      'document', COALESCE(v_documento, '')
    ),
    NOW(), NOW(), '', '', '', ''
  );

  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  ) VALUES (
    v_user_id,
    v_user_id,
    jsonb_build_object('sub', v_user_id::text, 'email', v_email),
    'email',
    v_user_id::text,
    NOW(), NOW(), NOW()
  );

  INSERT INTO public.perfis (
    id, email, nome_completo, role, documento, data_nascimento, telefone, ativo
  ) VALUES (
    v_user_id,
    v_email,
    v_nome,
    'PACIENTE',
    v_documento,
    p_data_nascimento,
    v_telefone,
    TRUE
  )
  RETURNING * INTO v_perfil;

  RETURN v_perfil;
END;
$$;

-- 4.10 RPC atômica: inicia (ou retoma) consulta e move agendamento para EM_ATENDIMENTO
CREATE OR REPLACE FUNCTION public.iniciar_consulta(p_agendamento_id UUID)
RETURNS public.consultas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_agendamento public.agendamentos;
  v_consulta public.consultas;
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos autenticados podem iniciar um atendimento.';
  END IF;

  SELECT * INTO v_agendamento
  FROM public.agendamentos
  WHERE id = p_agendamento_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Agendamento não encontrado.';
  END IF;

  IF v_agendamento.medico_id <> v_uid THEN
    RAISE EXCEPTION 'Este agendamento pertence a outro profissional médico.';
  END IF;

  IF v_agendamento.status NOT IN ('CONFIRMADO', 'EM_ATENDIMENTO') THEN
    RAISE EXCEPTION 'O atendimento só pode ser iniciado após o check-in do paciente pela recepção (status atual: %).', v_agendamento.status;
  END IF;

  IF v_agendamento.status = 'CONFIRMADO' THEN
    UPDATE public.agendamentos
    SET status = 'EM_ATENDIMENTO',
        atualizado_por_id = v_uid,
        atualizado_em = NOW()
    WHERE id = p_agendamento_id;
  END IF;

  INSERT INTO public.consultas (agendamento_id, paciente_id, medico_id)
  VALUES (v_agendamento.id, v_agendamento.paciente_id, v_agendamento.medico_id)
  ON CONFLICT (agendamento_id) DO NOTHING;

  SELECT * INTO v_consulta
  FROM public.consultas
  WHERE agendamento_id = p_agendamento_id;

  RETURN v_consulta;
END;
$$;

-- 4.11 RPC atômica: grava diagnóstico final, trava prontuário e conclui agendamento
CREATE OR REPLACE FUNCTION public.finalizar_consulta(
  p_consulta_id UUID,
  p_queixa_evolucao TEXT,
  p_diagnostico TEXT,
  p_cid_codigo TEXT DEFAULT NULL,
  p_conduta_orientacoes TEXT DEFAULT NULL
)
RETURNS public.consultas
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_consulta public.consultas;
  v_diagnostico TEXT := NULLIF(BTRIM(p_diagnostico), '');
  v_cid TEXT := UPPER(NULLIF(BTRIM(p_cid_codigo), ''));
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos autenticados podem finalizar uma consulta.';
  END IF;

  IF v_diagnostico IS NULL OR char_length(v_diagnostico) < 5 THEN
    RAISE EXCEPTION 'Informe o diagnóstico clínico (mínimo de 5 caracteres) antes de finalizar.';
  END IF;

  SELECT * INTO v_consulta
  FROM public.consultas
  WHERE id = p_consulta_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consulta não encontrada.';
  END IF;

  IF v_consulta.medico_id <> v_uid THEN
    RAISE EXCEPTION 'Você só pode finalizar consultas sob sua responsabilidade.';
  END IF;

  IF v_consulta.finalizada_em IS NOT NULL THEN
    RAISE EXCEPTION 'Esta consulta já foi finalizada anteriormente.';
  END IF;

  UPDATE public.consultas
  SET queixa_evolucao = NULLIF(BTRIM(p_queixa_evolucao), ''),
      diagnostico = v_diagnostico,
      cid_codigo = v_cid,
      conduta_orientacoes = NULLIF(BTRIM(p_conduta_orientacoes), ''),
      finalizada_em = NOW(),
      atualizado_em = NOW()
  WHERE id = p_consulta_id
  RETURNING * INTO v_consulta;

  UPDATE public.agendamentos
  SET status = 'CONCLUIDO',
      atualizado_por_id = v_uid,
      atualizado_em = NOW()
  WHERE id = v_consulta.agendamento_id;

  RETURN v_consulta;
END;
$$;

GRANT EXECUTE ON FUNCTION public.iniciar_consulta(UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.finalizar_consulta(UUID, TEXT, TEXT, TEXT, TEXT) TO authenticated;

UPDATE public.perfis
SET data_nascimento = DATE '1994-05-18'
WHERE id = '44444444-4444-4444-4444-444444444444'
  AND data_nascimento IS NULL;

DROP TRIGGER IF EXISTS trg_medicamentos_auditar_saldo_inicial ON public.medicamentos;
CREATE TRIGGER trg_medicamentos_auditar_saldo_inicial
  AFTER INSERT ON public.medicamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_auditar_saldo_inicial_medicamento();

-- 4.12 Trigger de Regras de Negócio da Agenda Médica
CREATE OR REPLACE FUNCTION public.fn_validar_regras_agendamento()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_inicio_local TIMESTAMP;
  v_fim_local TIMESTAMP;
  v_dia_semana INTEGER;
  v_hora_inicio TIME;
  v_hora_fim TIME;
  v_validar_slot BOOLEAN := FALSE;
BEGIN
  NEW.atualizado_em := NOW();

  IF current_user IN ('postgres', 'service_role') THEN
    RETURN NEW;
  END IF;

  NEW.atualizado_por_id := auth.uid();

  IF TG_OP = 'INSERT' AND public.current_app_role() = 'PACIENTE' THEN
    IF NEW.paciente_id IS DISTINCT FROM auth.uid() THEN
      RAISE EXCEPTION 'Pacientes só podem agendar consultas para o próprio perfil.';
    END IF;

    IF NEW.status IS DISTINCT FROM 'AGENDADO'
       OR NEW.classificacao_triagem IS NOT NULL
       OR NEW.notas_triagem IS NOT NULL THEN
      RAISE EXCEPTION 'Parâmetros internos de agendamento não são permitidos para o perfil Paciente.';
    END IF;
  END IF;

  IF TG_OP = 'UPDATE' AND public.current_app_role() = 'PACIENTE' THEN
    IF NEW.paciente_id IS DISTINCT FROM OLD.paciente_id
       OR NEW.medico_id IS DISTINCT FROM OLD.medico_id
       OR NEW.data_hora_inicio IS DISTINCT FROM OLD.data_hora_inicio
       OR NEW.data_hora_fim IS DISTINCT FROM OLD.data_hora_fim
       OR NEW.classificacao_triagem IS DISTINCT FROM OLD.classificacao_triagem
       OR NEW.notas_triagem IS DISTINCT FROM OLD.notas_triagem THEN
      RAISE EXCEPTION 'Pacientes não podem alterar dados internos, horário ou triagem diretamente.';
    END IF;

    IF NEW.status NOT IN ('REAGENDAMENTO_SOLICITADO', 'CANCELADO', 'FALTA_COBRADA') THEN
      RAISE EXCEPTION 'Ação não permitida para o perfil Paciente.';
    END IF;
  END IF;

  IF TG_OP = 'INSERT' THEN
    v_validar_slot := TRUE;
  ELSIF TG_OP = 'UPDATE' AND (
    NEW.data_hora_inicio IS DISTINCT FROM OLD.data_hora_inicio
    OR NEW.data_hora_fim IS DISTINCT FROM OLD.data_hora_fim
    OR NEW.medico_id IS DISTINCT FROM OLD.medico_id
  ) THEN
    v_validar_slot := TRUE;
  END IF;

  IF v_validar_slot THEN
    v_inicio_local := NEW.data_hora_inicio AT TIME ZONE 'America/Sao_Paulo';
    v_fim_local := NEW.data_hora_fim AT TIME ZONE 'America/Sao_Paulo';
    v_dia_semana := EXTRACT(ISODOW FROM v_inicio_local);
    v_hora_inicio := v_inicio_local::time;
    v_hora_fim := v_fim_local::time;

    IF v_dia_semana IN (6, 7) THEN
      RAISE EXCEPTION 'Não há atendimento médico aos finais de semana (sábado e domingo).';
    END IF;

    IF v_inicio_local::date <> v_fim_local::date THEN
      RAISE EXCEPTION 'O agendamento deve iniciar e terminar no mesmo dia.';
    END IF;

    IF NOT (
      (v_hora_inicio >= TIME '08:00' AND v_hora_fim <= TIME '12:00')
      OR
      (v_hora_inicio >= TIME '13:30' AND v_hora_fim <= TIME '19:00')
    ) THEN
      RAISE EXCEPTION 'Horário fora do expediente clínico (08:00–12:00 e 13:30–19:00).';
    END IF;

    IF NEW.data_hora_inicio < NOW() + INTERVAL '2 hours' THEN
      RAISE EXCEPTION 'Agendamentos devem ser realizados com, no mínimo, 2 horas de antecedência.';
    END IF;
  END IF;

  -- Regra de desmarcação: menos de 2h de antecedência aplica cobrança (FALTA_COBRADA)
  IF TG_OP = 'UPDATE'
     AND NEW.status IN ('CANCELADO', 'FALTA_COBRADA')
     AND OLD.status NOT IN ('CANCELADO', 'FALTA_COBRADA') THEN
    IF OLD.data_hora_inicio < NOW() + INTERVAL '2 hours' THEN
      NEW.cobrar_taxa_cancelamento := TRUE;
      NEW.status := 'FALTA_COBRADA';
    ELSE
      NEW.cobrar_taxa_cancelamento := FALSE;
      NEW.status := 'CANCELADO';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_agendamentos_regras ON public.agendamentos;
CREATE TRIGGER trg_agendamentos_regras
  BEFORE INSERT OR UPDATE ON public.agendamentos
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validar_regras_agendamento();

-- 4.13
CREATE OR REPLACE FUNCTION public.fn_validar_anamnese()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
  v_paciente_role TEXT;
BEGIN
  NEW.atualizado_em := NOW();

  IF current_user IN ('postgres', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos podem registrar ou atualizar anamneses.';
  END IF;

  SELECT role::TEXT INTO v_paciente_role
  FROM public.perfis
  WHERE id = NEW.paciente_id;

  IF v_paciente_role IS DISTINCT FROM 'PACIENTE' THEN
    RAISE EXCEPTION 'A anamnese deve estar vinculada a um perfil de paciente válido.';
  END IF;

  IF TG_OP = 'UPDATE' AND NEW.paciente_id IS DISTINCT FROM OLD.paciente_id THEN
    RAISE EXCEPTION 'Não é permitido transferir uma anamnese para outro paciente.';
  END IF;

  NEW.atualizado_por_id := auth.uid();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_anamnese ON public.anamneses;
CREATE TRIGGER trg_validar_anamnese
  BEFORE INSERT OR UPDATE ON public.anamneses
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validar_anamnese();

-- 4.14
CREATE OR REPLACE FUNCTION public.fn_validar_consulta()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  NEW.atualizado_em := NOW();

  IF current_user IN ('postgres', 'service_role') THEN
    RETURN NEW;
  END IF;

  IF public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos podem registrar ou editar consultas clínicas.';
  END IF;

  IF NEW.medico_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'Você só pode editar consultas vinculadas ao seu próprio perfil médico.';
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF OLD.finalizada_em IS NOT NULL THEN
      RAISE EXCEPTION 'Consulta já finalizada não pode ser alterada.';
    END IF;

    IF NEW.agendamento_id IS DISTINCT FROM OLD.agendamento_id
       OR NEW.paciente_id IS DISTINCT FROM OLD.paciente_id
       OR NEW.medico_id IS DISTINCT FROM OLD.medico_id THEN
      RAISE EXCEPTION 'Vínculos estruturais da consulta não podem ser alterados.';
    END IF;

    IF NEW.finalizada_em IS NOT NULL THEN
      RAISE EXCEPTION 'Utilize a operação finalizar_consulta para encerrar o atendimento.';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_validar_consulta ON public.consultas;
CREATE TRIGGER trg_validar_consulta
  BEFORE INSERT OR UPDATE ON public.consultas
  FOR EACH ROW
  EXECUTE FUNCTION public.fn_validar_consulta();

-- 4.15 RPC atômica: cria ou atualiza receituário e seus itens enquanto a consulta estiver aberta
CREATE OR REPLACE FUNCTION public.salvar_receituario(
  p_consulta_id UUID,
  p_validade_dias INTEGER DEFAULT 30,
  p_observacoes_gerais TEXT DEFAULT NULL,
  p_itens JSONB DEFAULT '[]'::jsonb
)
RETURNS public.receituarios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_consulta public.consultas;
  v_receituario public.receituarios;
  v_item JSONB;
  v_med_id UUID;
  v_med_nome TEXT;
  v_dosagem TEXT;
  v_frequencia TEXT;
  v_duracao INTEGER;
  v_instrucoes TEXT;
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos autenticados podem emitir ou editar receituários.';
  END IF;

  IF p_validade_dias IS NULL OR p_validade_dias < 1 OR p_validade_dias > 180 THEN
    RAISE EXCEPTION 'A validade do receituário deve ficar entre 1 e 180 dias.';
  END IF;

  IF p_itens IS NULL OR jsonb_typeof(p_itens) <> 'array' OR jsonb_array_length(p_itens) = 0 THEN
    RAISE EXCEPTION 'Adicione ao menos um medicamento antes de salvar o receituário.';
  END IF;

  SELECT * INTO v_consulta
  FROM public.consultas
  WHERE id = p_consulta_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consulta não encontrada.';
  END IF;

  IF v_consulta.medico_id <> v_uid THEN
    RAISE EXCEPTION 'Você só pode prescrever receituários nas suas próprias consultas.';
  END IF;

  IF v_consulta.finalizada_em IS NOT NULL THEN
    RAISE EXCEPTION 'Não é possível alterar o receituário após a finalização da consulta.';
  END IF;

  INSERT INTO public.receituarios (
    consulta_id,
    paciente_id,
    medico_id,
    emitido_em,
    validade_ate,
    status,
    observacoes_gerais
  ) VALUES (
    v_consulta.id,
    v_consulta.paciente_id,
    v_consulta.medico_id,
    NOW(),
    NOW() + make_interval(days => p_validade_dias),
    'ATIVO',
    NULLIF(BTRIM(p_observacoes_gerais), '')
  )
  ON CONFLICT (consulta_id) DO UPDATE
    SET emitido_em = NOW(),
        validade_ate = NOW() + make_interval(days => p_validade_dias),
        status = 'ATIVO',
        observacoes_gerais = NULLIF(BTRIM(p_observacoes_gerais), '')
  RETURNING * INTO v_receituario;

  DELETE FROM public.receituario_itens
  WHERE receituario_id = v_receituario.id;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_itens)
  LOOP
    v_med_id := NULLIF(BTRIM(COALESCE(v_item->>'medicamento_id', '')), '')::UUID;
    v_med_nome := NULLIF(BTRIM(COALESCE(v_item->>'medicamento_nome', '')), '');
    v_dosagem := NULLIF(BTRIM(COALESCE(v_item->>'dosagem', '')), '');
    v_frequencia := NULLIF(BTRIM(COALESCE(v_item->>'frequencia', '')), '');
    v_duracao := NULLIF(BTRIM(COALESCE(v_item->>'duracao_dias', '')), '')::INTEGER;
    v_instrucoes := NULLIF(BTRIM(COALESCE(v_item->>'instrucoes', '')), '');

    IF v_med_id IS NOT NULL THEN
      SELECT nome INTO v_med_nome
      FROM public.medicamentos
      WHERE id = v_med_id
        AND ativo = TRUE;

      IF NOT FOUND THEN
        RAISE EXCEPTION 'Medicamento selecionado do estoque não encontrado ou descontinuado.';
      END IF;
    END IF;

    IF v_med_nome IS NULL OR char_length(v_med_nome) < 2 THEN
      RAISE EXCEPTION 'Informe o nome do medicamento em todos os itens da prescrição.';
    END IF;

    IF v_dosagem IS NULL OR v_frequencia IS NULL THEN
      RAISE EXCEPTION 'Informe dosagem e frequência para o medicamento %.', v_med_nome;
    END IF;

    IF v_duracao IS NULL OR v_duracao <= 0 OR v_duracao > 365 THEN
      RAISE EXCEPTION 'A duração do tratamento deve estar entre 1 e 365 dias.';
    END IF;

    INSERT INTO public.receituario_itens (
      receituario_id,
      medicamento_id,
      medicamento_nome,
      dosagem,
      frequencia,
      duracao_dias,
      instrucoes
    ) VALUES (
      v_receituario.id,
      v_med_id,
      v_med_nome,
      v_dosagem,
      v_frequencia,
      v_duracao,
      v_instrucoes
    );
  END LOOP;

  RETURN v_receituario;
END;
$$;

-- 4.16 RPC atômica: remove receituário opcional enquanto a consulta ainda estiver em aberto
CREATE OR REPLACE FUNCTION public.remover_receituario(p_consulta_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_consulta public.consultas;
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos autenticados podem remover receituários.';
  END IF;

  SELECT * INTO v_consulta
  FROM public.consultas
  WHERE id = p_consulta_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Consulta não encontrada.';
  END IF;

  IF v_consulta.medico_id <> v_uid THEN
    RAISE EXCEPTION 'Você só pode alterar receituários das suas próprias consultas.';
  END IF;

  IF v_consulta.finalizada_em IS NOT NULL THEN
    RAISE EXCEPTION 'Não é possível remover o receituário de uma consulta já finalizada.';
  END IF;

  DELETE FROM public.receituarios
  WHERE consulta_id = p_consulta_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.salvar_receituario(UUID, INTEGER, TEXT, JSONB) TO authenticated;
GRANT EXECUTE ON FUNCTION public.remover_receituario(UUID) TO authenticated;

-- 4.17 RPC segura (LGPD): retorna apenas faixas de horários ocupados de um médico no intervalo
CREATE OR REPLACE FUNCTION public.listar_horarios_ocupados_medico(
  p_medico_id UUID,
  p_data_inicio TIMESTAMPTZ,
  p_data_fim TIMESTAMPTZ
)
RETURNS TABLE (
  data_hora_inicio TIMESTAMPTZ,
  data_hora_fim TIMESTAMPTZ
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para consultar disponibilidade.';
  END IF;

  IF p_data_fim <= p_data_inicio OR p_data_fim - p_data_inicio > INTERVAL '7 days' THEN
    RAISE EXCEPTION 'Intervalo de consulta de disponibilidade inválido.';
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM public.perfis
    WHERE id = p_medico_id
      AND role = 'MEDICO'
      AND ativo = TRUE
  ) THEN
    RAISE EXCEPTION 'Profissional médico não encontrado ou inativo.';
  END IF;

  RETURN QUERY
  SELECT a.data_hora_inicio, a.data_hora_fim
  FROM public.agendamentos a
  WHERE a.medico_id = p_medico_id
    AND a.status NOT IN ('CANCELADO', 'FALTA_COBRADA')
    AND a.data_hora_inicio >= p_data_inicio
    AND a.data_hora_inicio < p_data_fim
  ORDER BY a.data_hora_inicio ASC;
END;
$$;

GRANT EXECUTE ON FUNCTION public.listar_horarios_ocupados_medico(UUID, TIMESTAMPTZ, TIMESTAMPTZ)
  TO authenticated;

-- 4.18 RPC atômica: paciente solicita reemissão de receituário vencido
CREATE OR REPLACE FUNCTION public.solicitar_reemissao_receituario(
  p_receituario_id UUID,
  p_motivo TEXT
)
RETURNS public.receituarios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_motivo TEXT := NULLIF(BTRIM(COALESCE(p_motivo, '')), '');
  v_rec public.receituarios;
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'PACIENTE' THEN
    RAISE EXCEPTION 'Apenas pacientes autenticados podem solicitar reemissão de receituário.';
  END IF;

  IF v_motivo IS NULL OR char_length(v_motivo) < 10 THEN
    RAISE EXCEPTION 'Informe o motivo da solicitação (mínimo de 10 caracteres).';
  END IF;

  IF char_length(v_motivo) > 500 THEN
    RAISE EXCEPTION 'O motivo da solicitação deve ter no máximo 500 caracteres.';
  END IF;

  SELECT * INTO v_rec
  FROM public.receituarios
  WHERE id = p_receituario_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Receituário não encontrado.';
  END IF;

  IF v_rec.paciente_id <> v_uid THEN
    RAISE EXCEPTION 'Você só pode solicitar reemissão dos seus próprios receituários.';
  END IF;

  IF NOT (
    v_rec.status = 'VENCIDO'
    OR (v_rec.status IN ('ATIVO', 'REEMITIDO') AND v_rec.validade_ate < NOW())
  ) THEN
    RAISE EXCEPTION 'Apenas receituários vencidos podem ter reemissão solicitada.';
  END IF;

  UPDATE public.receituarios
  SET status = 'REEMISSAO_SOLICITADA',
      motivo_solicitacao_paciente = v_motivo,
      justificativa_medico = NULL
  WHERE id = p_receituario_id
  RETURNING * INTO v_rec;

  RETURN v_rec;
END;
$$;

-- 4.19 RPC atômica: médico aprova (reemite com nova validade) ou recusa a solicitação
CREATE OR REPLACE FUNCTION public.responder_reemissao_receituario(
  p_receituario_id UUID,
  p_aprovar BOOLEAN,
  p_justificativa TEXT,
  p_validade_dias INTEGER DEFAULT 30
)
RETURNS public.receituarios
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_justificativa TEXT := NULLIF(BTRIM(COALESCE(p_justificativa, '')), '');
  v_rec public.receituarios;
BEGIN
  IF v_uid IS NULL OR public.current_app_role() <> 'MEDICO' THEN
    RAISE EXCEPTION 'Apenas médicos autenticados podem responder solicitações de reemissão.';
  END IF;

  IF v_justificativa IS NULL OR char_length(v_justificativa) < 5 THEN
    RAISE EXCEPTION 'Informe a justificativa clínica da decisão (mínimo de 5 caracteres).';
  END IF;

  IF char_length(v_justificativa) > 500 THEN
    RAISE EXCEPTION 'A justificativa clínica deve ter no máximo 500 caracteres.';
  END IF;

  IF p_aprovar AND (p_validade_dias IS NULL OR p_validade_dias < 1 OR p_validade_dias > 180) THEN
    RAISE EXCEPTION 'A nova validade do receituário deve ficar entre 1 e 180 dias.';
  END IF;

  SELECT * INTO v_rec
  FROM public.receituarios
  WHERE id = p_receituario_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Receituário não encontrado.';
  END IF;

  IF v_rec.medico_id <> v_uid THEN
    RAISE EXCEPTION 'Apenas o médico prescritor pode analisar esta solicitação de reemissão.';
  END IF;

  IF v_rec.status <> 'REEMISSAO_SOLICITADA' THEN
    RAISE EXCEPTION 'Este receituário não possui solicitação de reemissão pendente.';
  END IF;

  IF p_aprovar THEN
    UPDATE public.receituarios
    SET status = 'REEMITIDO',
        validade_ate = NOW() + make_interval(days => p_validade_dias),
        justificativa_medico = v_justificativa,
        liberado_retroativamente_em = NOW()
    WHERE id = p_receituario_id
    RETURNING * INTO v_rec;
  ELSE
    UPDATE public.receituarios
    SET status = 'RECUSADO',
        justificativa_medico = v_justificativa
    WHERE id = p_receituario_id
    RETURNING * INTO v_rec;
  END IF;

  RETURN v_rec;
END;
$$;

GRANT EXECUTE ON FUNCTION public.solicitar_reemissao_receituario(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.responder_reemissao_receituario(UUID, BOOLEAN, TEXT, INTEGER)
  TO authenticated;

-- ============================================================================
-- 5. SEGURANÇA: ROW LEVEL SECURITY (RLS) GRANULAR POR OPERAÇÃO
-- ============================================================================

ALTER TABLE public.perfis ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.medicamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pedidos_estoque ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.estoque_movimentacoes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agendamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.consultas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receituarios ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.receituario_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.anamneses ENABLE ROW LEVEL SECURITY;

-- PERFIS
DROP POLICY IF EXISTS "perfis_leitura_autenticada" ON public.perfis;
DROP POLICY IF EXISTS "perfis_gestao_recepcao" ON public.perfis;
DROP POLICY IF EXISTS "perfis_leitura_restrita" ON public.perfis;
DROP POLICY IF EXISTS "perfis_update_restrito" ON public.perfis;

CREATE POLICY "perfis_leitura_restrita" ON public.perfis
  FOR SELECT TO authenticated
                                   USING (
                                   id = auth.uid()
                                   OR role = 'MEDICO'
                                   OR public.current_app_role() IN ('RECEPCIONISTA', 'MEDICO', 'GERENTE_ESTOQUE')
                                   );

DROP POLICY IF EXISTS "perfis_update_restrito" ON public.perfis;
CREATE POLICY "perfis_update_restrito" ON public.perfis
  FOR UPDATE TO authenticated
  USING (
    id = auth.uid()
    OR (public.current_app_role() = 'RECEPCIONISTA' AND role = 'PACIENTE')
  )
  WITH CHECK (
    id = auth.uid()
    OR (public.current_app_role() = 'RECEPCIONISTA' AND role = 'PACIENTE')
  );

-- MEDICAMENTOS
DROP POLICY IF EXISTS "medicamentos_leitura_geral" ON public.medicamentos;
DROP POLICY IF EXISTS "medicamentos_escrita_gerente" ON public.medicamentos;
DROP POLICY IF EXISTS "medicamentos_insert_gerente" ON public.medicamentos;
DROP POLICY IF EXISTS "medicamentos_update_gerente" ON public.medicamentos;

CREATE POLICY "medicamentos_leitura_geral" ON public.medicamentos
  FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "medicamentos_insert_gerente" ON public.medicamentos
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() = 'GERENTE_ESTOQUE');

CREATE POLICY "medicamentos_update_gerente" ON public.medicamentos
  FOR UPDATE TO authenticated
                      USING (public.current_app_role() = 'GERENTE_ESTOQUE')
      WITH CHECK (public.current_app_role() = 'GERENTE_ESTOQUE');

-- PEDIDOS DE ESTOQUE (vincula solicitante/gerente ao auth.uid())
DROP POLICY IF EXISTS "pedidos_estoque_leitura" ON public.pedidos_estoque;
DROP POLICY IF EXISTS "pedidos_estoque_insercao" ON public.pedidos_estoque;
DROP POLICY IF EXISTS "pedidos_estoque_update_gerente" ON public.pedidos_estoque;

CREATE POLICY "pedidos_estoque_leitura" ON public.pedidos_estoque
  FOR SELECT TO authenticated
                              USING (public.current_app_role() IN ('GERENTE_ESTOQUE', 'MEDICO'));

CREATE POLICY "pedidos_estoque_insercao" ON public.pedidos_estoque
  FOR INSERT TO authenticated
  WITH CHECK (
    status = 'PENDENTE'
    AND EXISTS (
      SELECT 1 FROM public.medicamentos m
      WHERE m.id = medicamento_id AND m.ativo = TRUE
    )
    AND (
      (public.current_app_role() = 'MEDICO' AND medico_solicitante_id = auth.uid() AND gerente_responsavel_id IS NULL)
      OR
      (public.current_app_role() = 'GERENTE_ESTOQUE' AND gerente_responsavel_id = auth.uid() AND medico_solicitante_id IS NULL)
    )
  );

CREATE POLICY "pedidos_estoque_update_gerente" ON public.pedidos_estoque
  FOR UPDATE TO authenticated
                      USING (public.current_app_role() = 'GERENTE_ESTOQUE' AND status IN ('PENDENTE', 'APROVADO'))
      WITH CHECK (public.current_app_role() = 'GERENTE_ESTOQUE' AND status IN ('APROVADO', 'CANCELADO'));

-- AUDITORIA DE ESTOQUE
DROP POLICY IF EXISTS "auditoria_estoque_gerente" ON public.estoque_movimentacoes;
DROP POLICY IF EXISTS "auditoria_estoque_leitura" ON public.estoque_movimentacoes;
DROP POLICY IF EXISTS "auditoria_estoque_insercao" ON public.estoque_movimentacoes;

CREATE POLICY "auditoria_estoque_leitura" ON public.estoque_movimentacoes
  FOR SELECT TO authenticated
                              USING (public.current_app_role() = 'GERENTE_ESTOQUE');

-- AGENDAMENTOS
DROP POLICY IF EXISTS "agendamentos_acesso" ON public.agendamentos;
DROP POLICY IF EXISTS "agendamentos_select" ON public.agendamentos;
DROP POLICY IF EXISTS "agendamentos_insert" ON public.agendamentos;
DROP POLICY IF EXISTS "agendamentos_update" ON public.agendamentos;

CREATE POLICY "agendamentos_select" ON public.agendamentos
  FOR SELECT TO authenticated
                                   USING (public.current_app_role() IN ('RECEPCIONISTA', 'MEDICO') OR paciente_id = auth.uid());

CREATE POLICY "agendamentos_insert" ON public.agendamentos
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() IN ('RECEPCIONISTA', 'MEDICO') OR paciente_id = auth.uid());

CREATE POLICY "agendamentos_update" ON public.agendamentos
  FOR UPDATE TO authenticated
                      USING (public.current_app_role() IN ('RECEPCIONISTA', 'MEDICO') OR paciente_id = auth.uid())
      WITH CHECK (public.current_app_role() IN ('RECEPCIONISTA', 'MEDICO') OR paciente_id = auth.uid());

-- CONSULTAS
DROP POLICY IF EXISTS consultas_select_restrito ON public.consultas;
CREATE POLICY consultas_select_restrito ON public.consultas
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() = 'MEDICO'
    OR (
      public.current_app_role() = 'PACIENTE'
      AND paciente_id = auth.uid()
      AND finalizada_em IS NOT NULL
    )
  );

DROP POLICY IF EXISTS consultas_insert_medico ON public.consultas;
CREATE POLICY consultas_insert_medico ON public.consultas
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() = 'MEDICO'
    AND medico_id = auth.uid()
  );

DROP POLICY IF EXISTS consultas_update_medico ON public.consultas;
CREATE POLICY consultas_update_medico ON public.consultas
  FOR UPDATE TO authenticated
  USING (
    public.current_app_role() = 'MEDICO'
    AND medico_id = auth.uid()
    AND finalizada_em IS NULL
  )
  WITH CHECK (
    public.current_app_role() = 'MEDICO'
    AND medico_id = auth.uid()
    AND finalizada_em IS NULL
  );

-- RECEITUÁRIOS E ITENS
DROP POLICY IF EXISTS "receituarios_acesso" ON public.receituarios;
DROP POLICY IF EXISTS "receituarios_select" ON public.receituarios;
DROP POLICY IF EXISTS "receituarios_insert_medico" ON public.receituarios;
DROP POLICY IF EXISTS "receituarios_update" ON public.receituarios;
DROP POLICY IF EXISTS "receituario_itens_acesso" ON public.receituario_itens;
DROP POLICY IF EXISTS "receituario_itens_select" ON public.receituario_itens;
DROP POLICY IF EXISTS "receituario_itens_insert_medico" ON public.receituario_itens;

CREATE POLICY "receituarios_select" ON public.receituarios
  FOR SELECT TO authenticated
                                                  USING (public.current_app_role() = 'MEDICO' OR paciente_id = auth.uid());

CREATE POLICY "receituarios_insert_medico" ON public.receituarios
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() = 'MEDICO'
    AND medico_id = auth.uid()
    AND EXISTS (
      SELECT 1 FROM public.consultas c
      WHERE c.id = consulta_id
        AND c.medico_id = auth.uid()
        AND c.finalizada_em IS NULL
    )
  );

CREATE POLICY "receituarios_update" ON public.receituarios
  FOR UPDATE TO authenticated
  USING (public.current_app_role() = 'MEDICO' AND medico_id = auth.uid())
  WITH CHECK (public.current_app_role() = 'MEDICO' AND medico_id = auth.uid());

CREATE POLICY "receituario_itens_select" ON public.receituario_itens
  FOR SELECT TO authenticated
               USING (
               public.current_app_role() = 'MEDICO'
               OR EXISTS (
               SELECT 1 FROM public.receituarios r
               WHERE r.id = receituario_id AND r.paciente_id = auth.uid()
               )
               );

CREATE POLICY "receituario_itens_insert_medico" ON public.receituario_itens
  FOR INSERT TO authenticated
  WITH CHECK (
    public.current_app_role() = 'MEDICO'
    AND EXISTS (
      SELECT 1
      FROM public.receituarios r
      JOIN public.consultas c ON c.id = r.consulta_id
      WHERE r.id = receituario_id
        AND r.medico_id = auth.uid()
        AND c.finalizada_em IS NULL
    )
  );

-- ANAMNESES
DROP POLICY IF EXISTS anamneses_select_restrito ON public.anamneses;
CREATE POLICY anamneses_select_restrito ON public.anamneses
  FOR SELECT TO authenticated
  USING (
    public.current_app_role() = 'MEDICO'
    OR (public.current_app_role() = 'PACIENTE' AND paciente_id = auth.uid())
  );

DROP POLICY IF EXISTS anamneses_insert_medico ON public.anamneses;
CREATE POLICY anamneses_insert_medico ON public.anamneses
  FOR INSERT TO authenticated
  WITH CHECK (public.current_app_role() = 'MEDICO');

DROP POLICY IF EXISTS anamneses_update_medico ON public.anamneses;
CREATE POLICY anamneses_update_medico ON public.anamneses
  FOR UPDATE TO authenticated
  USING (public.current_app_role() = 'MEDICO')
  WITH CHECK (public.current_app_role() = 'MEDICO');

-- ============================================================================
-- 6. RESET DE DEMONSTRAÇÃO + SEED COMPLETO (100% REEXECUTÁVEL)
-- Senha padrão para todos os usuários de teste: Clinica@2026
-- ============================================================================

-- Funções temporárias (somem automaticamente ao encerrar a sessão) para gerar
-- datas úteis válidas em America/Sao_Paulo sem poluir o schema public.
CREATE OR REPLACE FUNCTION pg_temp.shift_business_days(p_base DATE, p_offset INTEGER)
RETURNS DATE
LANGUAGE plpgsql
AS $$
DECLARE
  v_cur DATE := p_base;
  v_step INTEGER := CASE WHEN p_offset >= 0 THEN 1 ELSE -1 END;
  v_rem INTEGER := ABS(p_offset);
BEGIN
  -- Garante ponto de partida em dia útil (sábado/domingo avança para segunda)
  WHILE EXTRACT(ISODOW FROM v_cur) IN (6, 7) LOOP
    v_cur := v_cur + 1;
  END LOOP;

  WHILE v_rem > 0 LOOP
    v_cur := v_cur + v_step;
    IF EXTRACT(ISODOW FROM v_cur) NOT IN (6, 7) THEN
      v_rem := v_rem - 1;
    END IF;
  END LOOP;

  RETURN v_cur;
END;
$$;

CREATE OR REPLACE FUNCTION pg_temp.sp_ts(p_date DATE, p_time TIME)
RETURNS TIMESTAMPTZ
LANGUAGE sql
STABLE
AS $$
  SELECT (p_date + p_time) AT TIME ZONE 'America/Sao_Paulo';
$$;

DO $$
DECLARE
  -- Equipe fixa (preserva UUIDs e credenciais do preenchimento rápido no Login)
  v_rec_id  UUID := '11111111-1111-1111-1111-111111111111';
  v_med1_id UUID := '22222222-2222-2222-2222-222222222222';
  v_est_id  UUID := '33333333-3333-3333-3333-333333333333';
  v_med2_id UUID := '55555555-5555-5555-5555-555555555555';
  v_med3_id UUID := '66666666-6666-6666-6666-666666666666';

  -- Pacientes (v_pac1_id = conta principal de demonstração paciente@medicore.com)
  v_pac1_id UUID := '44444444-4444-4444-4444-444444444444';
  v_pac2_id UUID := '44444444-4444-4444-4444-444444444442';
  v_pac3_id UUID := '44444444-4444-4444-4444-444444444443';
  v_pac4_id UUID := '44444444-4444-4444-4444-444444444445';
  v_pac5_id UUID := '44444444-4444-4444-4444-444444444446';

  -- Medicamentos
  v_m01 UUID := 'aaaaaaaa-0001-0001-0001-000000000001';
  v_m02 UUID := 'aaaaaaaa-0001-0001-0001-000000000002';
  v_m03 UUID := 'aaaaaaaa-0001-0001-0001-000000000003';
  v_m04 UUID := 'aaaaaaaa-0001-0001-0001-000000000004';
  v_m05 UUID := 'aaaaaaaa-0001-0001-0001-000000000005';
  v_m06 UUID := 'aaaaaaaa-0001-0001-0001-000000000006';
  v_m07 UUID := 'aaaaaaaa-0001-0001-0001-000000000007';
  v_m08 UUID := 'aaaaaaaa-0001-0001-0001-000000000008';
  v_m09 UUID := 'aaaaaaaa-0001-0001-0001-000000000009';
  v_m10 UUID := 'aaaaaaaa-0001-0001-0001-000000000010';
  v_m11 UUID := 'aaaaaaaa-0001-0001-0001-000000000011';
  v_m12 UUID := 'aaaaaaaa-0001-0001-0001-000000000012';
  v_m13 UUID := 'aaaaaaaa-0001-0001-0001-000000000013';
  v_m14 UUID := 'aaaaaaaa-0001-0001-0001-000000000014';

  -- Agendamentos
  v_ag01 UUID := 'cccccccc-0001-0001-0001-000000000001';
  v_ag02 UUID := 'cccccccc-0001-0001-0001-000000000002';
  v_ag03 UUID := 'cccccccc-0001-0001-0001-000000000003';
  v_ag04 UUID := 'cccccccc-0001-0001-0001-000000000004';
  v_ag05 UUID := 'cccccccc-0001-0001-0001-000000000005';
  v_ag06 UUID := 'cccccccc-0001-0001-0001-000000000006';
  v_ag07 UUID := 'cccccccc-0001-0001-0001-000000000007';
  v_ag08 UUID := 'cccccccc-0001-0001-0001-000000000008';
  v_ag09 UUID := 'cccccccc-0001-0001-0001-000000000009';
  v_ag10 UUID := 'cccccccc-0001-0001-0001-000000000010';
  v_ag11 UUID := 'cccccccc-0001-0001-0001-000000000011';
  v_ag12 UUID := 'cccccccc-0001-0001-0001-000000000012';
  v_ag13 UUID := 'cccccccc-0001-0001-0001-000000000013';
  v_ag14 UUID := 'cccccccc-0001-0001-0001-000000000014';
  v_ag15 UUID := 'cccccccc-0001-0001-0001-000000000015';
  v_ag16 UUID := 'cccccccc-0001-0001-0001-000000000016';
  v_ag17 UUID := 'cccccccc-0001-0001-0001-000000000017';
  v_ag18 UUID := 'cccccccc-0001-0001-0001-000000000018';
  v_ag19 UUID := 'cccccccc-0001-0001-0001-000000000019';
  v_ag20 UUID := 'cccccccc-0001-0001-0001-000000000020';
  v_ag21 UUID := 'cccccccc-0001-0001-0001-000000000021';
  v_ag22 UUID := 'cccccccc-0001-0001-0001-000000000022';
  v_ag23 UUID := 'cccccccc-0001-0001-0001-000000000023';

  -- Consultas
  v_co01 UUID := 'dddddddd-0001-0001-0001-000000000001';
  v_co02 UUID := 'dddddddd-0001-0001-0001-000000000002';
  v_co03 UUID := 'dddddddd-0001-0001-0001-000000000003';
  v_co04 UUID := 'dddddddd-0001-0001-0001-000000000004';
  v_co05 UUID := 'dddddddd-0001-0001-0001-000000000005';
  v_co06 UUID := 'dddddddd-0001-0001-0001-000000000006';
  v_co07 UUID := 'dddddddd-0001-0001-0001-000000000007';
  v_co08 UUID := 'dddddddd-0001-0001-0001-000000000008';
  v_co09 UUID := 'dddddddd-0001-0001-0001-000000000009';
  v_co10 UUID := 'dddddddd-0001-0001-0001-000000000010';

  -- Receituários
  v_rx01 UUID := 'eeeeeeee-0001-0001-0001-000000000001';
  v_rx02 UUID := 'eeeeeeee-0001-0001-0001-000000000002';
  v_rx03 UUID := 'eeeeeeee-0001-0001-0001-000000000003';
  v_rx04 UUID := 'eeeeeeee-0001-0001-0001-000000000004';
  v_rx05 UUID := 'eeeeeeee-0001-0001-0001-000000000005';
  v_rx06 UUID := 'eeeeeeee-0001-0001-0001-000000000006';
  v_rx07 UUID := 'eeeeeeee-0001-0001-0001-000000000007';

  v_pw_hash TEXT := crypt('Clinica@2026', gen_salt('bf'));

  -- Calendário útil dinâmico (America/Sao_Paulo)
  v_hoje_sp  DATE := (NOW() AT TIME ZONE 'America/Sao_Paulo')::date;
  v_dia_base DATE := pg_temp.shift_business_days(v_hoje_sp, 0);
  v_d1       DATE := pg_temp.shift_business_days(v_dia_base, 1);
  v_d2       DATE := pg_temp.shift_business_days(v_dia_base, 2);
  v_d3       DATE := pg_temp.shift_business_days(v_dia_base, 3);

  v_p1       DATE := pg_temp.shift_business_days(v_dia_base, -1);
  v_p2       DATE := pg_temp.shift_business_days(v_dia_base, -2);
  v_p3       DATE := pg_temp.shift_business_days(v_dia_base, -3);
  v_p4       DATE := pg_temp.shift_business_days(v_dia_base, -4);
  v_p5       DATE := pg_temp.shift_business_days(v_dia_base, -5);
  v_p6       DATE := pg_temp.shift_business_days(v_dia_base, -6);
  v_p12      DATE := pg_temp.shift_business_days(v_dia_base, -12);
  v_p15      DATE := pg_temp.shift_business_days(v_dia_base, -15);
  v_p22      DATE := pg_temp.shift_business_days(v_dia_base, -22);
  v_p35      DATE := pg_temp.shift_business_days(v_dia_base, -35);
BEGIN
  -- --------------------------------------------------------------------------
  -- 6.1 LIMPEZA TOTAL DOS DADOS DE DOMÍNIO E USUÁRIOS EXTRAS DE TESTE
  -- --------------------------------------------------------------------------
  TRUNCATE TABLE
    public.receituario_itens,
    public.receituarios,
    public.consultas,
    public.agendamentos,
    public.anamneses,
    public.estoque_movimentacoes,
    public.pedidos_estoque,
    public.medicamentos
  RESTART IDENTITY CASCADE;

  DELETE FROM auth.users
  WHERE (id IN (SELECT id FROM public.perfis) OR email LIKE '%@medicore.com')
    AND id NOT IN (
      v_rec_id, v_med1_id, v_est_id, v_med2_id, v_med3_id,
      v_pac1_id, v_pac2_id, v_pac3_id, v_pac4_id, v_pac5_id
    );

  -- --------------------------------------------------------------------------
  -- 6.2 USUÁRIOS (auth.users + auth.identities + public.perfis)
  -- --------------------------------------------------------------------------
  INSERT INTO auth.users (
    instance_id, id, aud, role, email, encrypted_password,
    email_confirmed_at, raw_app_meta_data, raw_user_meta_data,
    created_at, updated_at, confirmation_token, recovery_token,
    email_change_token_new, email_change
  ) VALUES
    (
      '00000000-0000-0000-0000-000000000000', v_rec_id, 'authenticated', 'authenticated',
      'recepcao@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Camila Andrade","role":"RECEPCIONISTA","document":"MAT-1042"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_med1_id, 'authenticated', 'authenticated',
      'medico@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Dr. Henrique Vasconcelos","role":"MEDICO","document":"CRM-SP 148.920"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_est_id, 'authenticated', 'authenticated',
      'estoque@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Roberto Nogueira","role":"GERENTE_ESTOQUE","document":"MAT-2088"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_med2_id, 'authenticated', 'authenticated',
      'dra.beatriz@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Dra. Beatriz Alencar","role":"MEDICO","document":"CRM-SP 192.410"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_med3_id, 'authenticated', 'authenticated',
      'dr.rafael@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Dr. Rafael Monteiro","role":"MEDICO","document":"CRM-SP 215.304"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_pac1_id, 'authenticated', 'authenticated',
      'paciente@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Lucas Mendes","role":"PACIENTE","document":"529.982.247-25"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_pac2_id, 'authenticated', 'authenticated',
      'mariana.costa@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Mariana Costa Silva","role":"PACIENTE","document":"153.509.460-56"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_pac3_id, 'authenticated', 'authenticated',
      'carlos.pereira@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Carlos Eduardo Pereira","role":"PACIENTE","document":"390.533.447-05"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_pac4_id, 'authenticated', 'authenticated',
      'fernanda.rocha@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Fernanda Oliveira Rocha","role":"PACIENTE","document":"714.287.938-60"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_pac5_id, 'authenticated', 'authenticated',
      'joao.almeida@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"João Pedro Almeida","role":"PACIENTE","document":"846.219.530-60"}',
      NOW(), NOW(), '', '', '', ''
    )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    encrypted_password = EXCLUDED.encrypted_password,
    raw_user_meta_data = EXCLUDED.raw_user_meta_data,
    updated_at = NOW();

  INSERT INTO auth.identities (
    id, user_id, identity_data, provider, provider_id, last_sign_in_at, created_at, updated_at
  )
  SELECT
    u.id,
    u.id,
    jsonb_build_object('sub', u.id::text, 'email', u.email),
    'email',
    u.id::text,
    NOW(),
    NOW(),
    NOW()
  FROM auth.users u
  WHERE u.id IN (
    v_rec_id, v_med1_id, v_est_id, v_med2_id, v_med3_id,
    v_pac1_id, v_pac2_id, v_pac3_id, v_pac4_id, v_pac5_id
  )
  ON CONFLICT (provider, provider_id) DO NOTHING;

  INSERT INTO public.perfis (
    id, email, nome_completo, role, documento, especialidade, telefone, data_nascimento, ativo, criado_em
  ) VALUES
    (v_rec_id,  'recepcao@medicore.com',       'Camila Andrade',           'RECEPCIONISTA',   'MAT-1042',       NULL,                          '(11) 98811-2233', DATE '1991-04-12', TRUE, NOW() - INTERVAL '180 days'),
    (v_med1_id, 'medico@medicore.com',         'Dr. Henrique Vasconcelos', 'MEDICO',          'CRM-SP 148.920', 'Clínica Geral / Cardiologia', '(11) 97744-5566', DATE '1982-08-21', TRUE, NOW() - INTERVAL '180 days'),
    (v_est_id,  'estoque@medicore.com',        'Roberto Nogueira',         'GERENTE_ESTOQUE', 'MAT-2088',       NULL,                          '(11) 96633-4455', DATE '1986-01-30', TRUE, NOW() - INTERVAL '180 days'),
    (v_med2_id, 'dra.beatriz@medicore.com',    'Dra. Beatriz Alencar',     'MEDICO',          'CRM-SP 192.410', 'Dermatologia',                '(11) 99555-1212', DATE '1987-10-15', TRUE, NOW() - INTERVAL '120 days'),
    (v_med3_id, 'dr.rafael@medicore.com',      'Dr. Rafael Monteiro',      'MEDICO',          'CRM-SP 215.304', 'Ortopedia e Traumatologia',   '(11) 99444-3434', DATE '1984-06-09', TRUE, NOW() - INTERVAL '90 days'),
    (v_pac1_id, 'paciente@medicore.com',       'Lucas Mendes',             'PACIENTE',        '529.982.247-25', NULL,                          '(11) 99123-4567', DATE '1994-05-18', TRUE, NOW() - INTERVAL '60 days'),
    (v_pac2_id, 'mariana.costa@medicore.com',  'Mariana Costa Silva',      'PACIENTE',        '153.509.460-56', NULL,                          '(11) 99234-5678', DATE '1988-09-23', TRUE, NOW() - INTERVAL '25 days'),
    (v_pac3_id, 'carlos.pereira@medicore.com', 'Carlos Eduardo Pereira',   'PACIENTE',        '390.533.447-05', NULL,                          '(11) 99345-6789', DATE '1971-03-11', TRUE, NOW() - INTERVAL '14 days'),
    (v_pac4_id, 'fernanda.rocha@medicore.com', 'Fernanda Oliveira Rocha',  'PACIENTE',        '714.287.938-60', NULL,                          '(11) 99456-7890', DATE '1999-11-04', TRUE, NOW() - INTERVAL '4 days'),
    (v_pac5_id, 'joao.almeida@medicore.com',   'João Pedro Almeida',       'PACIENTE',        '846.219.530-60', NULL,                          '(11) 99567-8901', DATE '1963-07-29', TRUE, NOW() - INTERVAL '2 days')
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    nome_completo = EXCLUDED.nome_completo,
    role = EXCLUDED.role,
    documento = EXCLUDED.documento,
    especialidade = EXCLUDED.especialidade,
    telefone = EXCLUDED.telefone,
    data_nascimento = EXCLUDED.data_nascimento,
    ativo = EXCLUDED.ativo,
    criado_em = EXCLUDED.criado_em,
    atualizado_em = NOW();

  -- --------------------------------------------------------------------------
  -- 6.3 CATÁLOGO DE MEDICAMENTOS (14 itens: NORMAL, REPOSICAO e Descontinuado)
  -- --------------------------------------------------------------------------
  INSERT INTO public.medicamentos (
    id, codigo_sku, nome, principio_ativo, unidade_medida, quantidade_atual, estoque_minimo, ativo
  ) VALUES
    (v_m01, 'MED-001', 'Amoxicilina 500mg',                 'Amoxicilina Tri-hidratada', 'Caixa c/ 21 caps',  32, 50, TRUE),
    (v_m02, 'MED-002', 'Dipirona Monoidratada 1g',          'Dipirona Sódica',           'Caixa c/ 10 comp', 140, 50, TRUE),
    (v_m03, 'MED-003', 'Losartana Potássica 50mg',          'Losartana Potássica',       'Caixa c/ 30 comp',  18, 50, TRUE),
    (v_m04, 'MED-004', 'Omeprazol 20mg',                    'Omeprazol',                 'Frasco c/ 28 caps', 85, 50, TRUE),
    (v_m05, 'MED-005', 'Nimesulida 100mg (Descontinuado)',  'Nimesulida',                'Caixa c/ 12 comp',   0, 50, FALSE),
    (v_m06, 'MED-006', 'Azitromicina 500mg',                'Azitromicina Di-hidratada', 'Caixa c/ 5 comp',   24, 40, TRUE),
    (v_m07, 'MED-007', 'Paracetamol 750mg',                 'Paracetamol',               'Caixa c/ 20 comp', 180, 60, TRUE),
    (v_m08, 'MED-008', 'Ibuprofeno 600mg',                  'Ibuprofeno',                'Caixa c/ 20 comp',  42, 50, TRUE),
    (v_m09, 'MED-009', 'Cloridrato de Metformina 850mg',    'Metformina',                'Caixa c/ 30 comp', 110, 50, TRUE),
    (v_m10, 'MED-010', 'Sinvastatina 20mg',                 'Sinvastatina',              'Caixa c/ 30 comp',  64, 40, TRUE),
    (v_m11, 'MED-011', 'Loratadina 10mg',                   'Loratadina',                'Caixa c/ 12 comp',  15, 40, TRUE),
    (v_m12, 'MED-012', 'Prednisona 20mg',                   'Prednisona',                'Caixa c/ 20 comp',  58, 30, TRUE),
    (v_m13, 'MED-013', 'Cetoconazol Creme 20mg/g',          'Cetoconazol',               'Bisnaga 30g',       28, 30, TRUE),
    (v_m14, 'MED-014', 'Ciclobenzaprina 10mg',              'Cloridrato de Ciclobenzaprina', 'Caixa c/ 15 comp', 72, 40, TRUE);

  -- --------------------------------------------------------------------------
  -- 6.4 PEDIDOS DE COMPRA / REESTOQUE (7 pedidos cobrindo os 4 status)
  -- --------------------------------------------------------------------------
  INSERT INTO public.pedidos_estoque (
    id, medicamento_id, quantidade_solicitada, status, medico_solicitante_id, gerente_responsavel_id, justificativa, criado_em, atualizado_em
  ) VALUES
    ('ab000001-0001-0001-0001-000000000001', v_m03,  80, 'PENDENTE',  v_med1_id, NULL,     'Estoque crítico de anti-hipertensivo para retorno cardiológico.', NOW() - INTERVAL '2 days',  NOW() - INTERVAL '2 days'),
    ('ab000001-0001-0001-0001-000000000002', v_m13,  40, 'PENDENTE',  v_med2_id, NULL,     'Alta demanda ambulatorial na agenda de dermatologia.',           NOW() - INTERVAL '1 day',   NOW() - INTERVAL '1 day'),
    ('ab000001-0001-0001-0001-000000000003', v_m11,  60, 'PENDENTE',  NULL,      v_est_id, 'Reposição preventiva — saldo abaixo de 50% do mínimo.',          NOW() - INTERVAL '12 hours', NOW() - INTERVAL '12 hours'),
    ('ab000001-0001-0001-0001-000000000004', v_m01, 100, 'APROVADO',  v_med1_id, v_est_id, 'Pedido aprovado junto ao fornecedor — aguardando entrega.',      NOW() - INTERVAL '4 days',  NOW() - INTERVAL '2 days'),
    ('ab000001-0001-0001-0001-000000000005', v_m06,  50, 'APROVADO',  NULL,      v_est_id, 'Reposição de antibiótico para demanda respiratória.',            NOW() - INTERVAL '3 days',  NOW() - INTERVAL '1 day'),
    ('ab000001-0001-0001-0001-000000000006', v_m14,  50, 'RECEBIDO',  v_med3_id, v_est_id, 'Solicitação da ortopedia recebida e conferida no lote #4821.',   NOW() - INTERVAL '6 days',  NOW() - INTERVAL '1 day'),
    ('ab000001-0001-0001-0001-000000000007', v_m08,  30, 'CANCELADO', v_med1_id, v_est_id, 'Cancelado — solicitação consolidada em compra trimestral.',       NOW() - INTERVAL '9 days',  NOW() - INTERVAL '7 days');

  -- --------------------------------------------------------------------------
  -- 6.5 AUDITORIA DE ESTOQUE (19 movimentações em 26 dias — relatórios ricos)
  -- Saldos finais coerentes com quantidade_atual da tabela medicamentos.
  -- --------------------------------------------------------------------------
  INSERT INTO public.estoque_movimentacoes (
    id, medicamento_id, tipo, quantidade_anterior, quantidade_movimentada, quantidade_posterior,
    gerente_responsavel_id, medico_solicitante_id, observacao, criado_em
  ) VALUES
    ('bbbbbbbb-0001-0001-0001-000000000001', v_m01, 'ENTRADA',   0, 60,  60, v_est_id, NULL,      'Entrada mensal de estoque — NF #10492',                               NOW() - INTERVAL '26 days'),
    ('bbbbbbbb-0001-0001-0001-000000000002', v_m02, 'ENTRADA',  80, 80, 160, v_est_id, NULL,      'Reposição programada de analgésicos — NF #10510',                     NOW() - INTERVAL '25 days'),
    ('bbbbbbbb-0001-0001-0001-000000000003', v_m03, 'ENTRADA',  20, 50,  70, v_est_id, NULL,      'Recebimento de compra mensal — lote 26A',                             NOW() - INTERVAL '21 days'),
    ('bbbbbbbb-0001-0001-0001-000000000004', v_m04, 'ENTRADA',  45, 50,  95, v_est_id, NULL,      'Reposição distribuidora FarmaSul — NF #10588',                        NOW() - INTERVAL '18 days'),
    ('bbbbbbbb-0001-0001-0001-000000000005', v_m06, 'SAIDA',    54, 30,  24, v_est_id, v_med1_id, 'Dispensação ambulatorial — pico de quadros respiratórios',            NOW() - INTERVAL '16 days'),
    ('bbbbbbbb-0001-0001-0001-000000000006', v_m01, 'SAIDA',    60, 10,  50, v_est_id, v_med1_id, 'Dispensação ambulatorial — clínica geral',                            NOW() - INTERVAL '14 days'),
    ('bbbbbbbb-0001-0001-0001-000000000007', v_m07, 'ENTRADA', 100, 80, 180, v_est_id, NULL,      'Compra de lote promocional — validade 24 meses',                      NOW() - INTERVAL '12 days'),
    ('bbbbbbbb-0001-0001-0001-000000000008', v_m03, 'SAIDA',    70, 32,  38, v_est_id, v_med1_id, 'Dispensação para pacientes em acompanhamento cardiológico',           NOW() - INTERVAL '11 days'),
    ('bbbbbbbb-0001-0001-0001-000000000009', v_m09, 'AJUSTE',  104,  6, 110, v_est_id, NULL,      'Inventário rotativo — 6 caixas localizadas na prateleira B2',         NOW() - INTERVAL '10 days'),
    ('bbbbbbbb-0001-0001-0001-000000000010', v_m02, 'SAIDA',   160, 15, 145, v_est_id, v_med1_id, 'Dispensação pronto-atendimento ambulatorial',                         NOW() - INTERVAL '9 days'),
    ('bbbbbbbb-0001-0001-0001-000000000011', v_m08, 'SAIDA',    70, 28,  42, v_est_id, v_med3_id, 'Dispensação pós-consulta ortopédica — saldo entrou em reposição',     NOW() - INTERVAL '8 days'),
    ('bbbbbbbb-0001-0001-0001-000000000012', v_m12, 'AJUSTE',   58,  0,  58, v_est_id, NULL,      'Conferência cíclica de corticoides — saldo íntegro sem divergência',  NOW() - INTERVAL '7 days'),
    ('bbbbbbbb-0001-0001-0001-000000000013', v_m04, 'SAIDA',    95, 10,  85, v_est_id, v_med1_id, 'Dispensação ambulatorial — gastroenterologia/clínica',                NOW() - INTERVAL '6 days'),
    ('bbbbbbbb-0001-0001-0001-000000000014', v_m11, 'SAIDA',    45, 30,  15, v_est_id, v_med2_id, 'Dispensação dermatologia — crises alérgicas sazonais',                NOW() - INTERVAL '5 days'),
    ('bbbbbbbb-0001-0001-0001-000000000015', v_m01, 'SAIDA',    50, 18,  32, v_est_id, v_med1_id, 'Dispensação ambulatorial — estoque entrou em alerta de reposição',    NOW() - INTERVAL '4 days'),
    ('bbbbbbbb-0001-0001-0001-000000000016', v_m03, 'SAIDA',    38, 20,  18, v_est_id, v_med1_id, 'Dispensação cardiologia — alerta crítico (< 50)',                     NOW() - INTERVAL '3 days'),
    ('bbbbbbbb-0001-0001-0001-000000000017', v_m13, 'SAIDA',    46, 18,  28, v_est_id, v_med2_id, 'Dispensação ambulatorial — dermatologia',                             NOW() - INTERVAL '3 days'),
    ('bbbbbbbb-0001-0001-0001-000000000018', v_m02, 'AJUSTE',  145,  5, 140, v_est_id, NULL,      'Inventário mensal — baixa de 5 caixas com embalagem avariada',        NOW() - INTERVAL '2 days'),
    ('bbbbbbbb-0001-0001-0001-000000000019', v_m14, 'ENTRADA',  22, 50,  72, v_est_id, v_med3_id, 'Recebimento do pedido #ab000001',                                     NOW() - INTERVAL '1 day');

  -- --------------------------------------------------------------------------
  -- 6.6 ANAMNESES (4 fichas vivas preenchidas + 1 paciente sem anamnese)
  -- --------------------------------------------------------------------------
  INSERT INTO public.anamneses (
    paciente_id, tipo_sanguineo, alergias, condicoes_cronicas, medicacoes_uso_continuo,
    cirurgias_previas, historico_familiar, observacoes_gerais, atualizado_por_id
  ) VALUES
    (
      v_pac1_id, 'O+',
      'Dipirona sódica (urticária leve)',
      'Hipertensão arterial estágio 1 controlada',
      'Losartana Potássica 50mg — 1x ao dia pela manhã',
      'Apendicectomia (2016), sem intercorrências',
      'Pai hipertenso; mãe com hipotireoidismo',
      'Pratica caminhada 3x por semana. Nega tabagismo.',
      v_med1_id
    ),
    (
      v_pac2_id, 'A+',
      'Penicilina e Amoxicilina (edema labial — EVITAR beta-lactâmicos)',
      'Rinite alérgica persistente leve',
      'Loratadina 10mg sob demanda em crises',
      'Cesariana (2020), boa cicatrização',
      'Mãe com asma brônquica',
      'Acompanhamento periódico de sintomas respiratórios sazonais.',
      v_med1_id
    ),
    (
      v_pac3_id, 'B+',
      NULL,
      'Diabetes Mellitus tipo 2 e dislipidemia',
      'Metformina 850mg (2x/dia) e Sinvastatina 20mg (noite)',
      'Colecistectomia videolaparoscópica (2019)',
      'Pai com histórico de IAM aos 64 anos',
      'Em reeducação alimentar com nutricionista.',
      v_med1_id
    ),
    (
      v_pac5_id, 'AB-',
      'Contraste iodado e anti-inflamatórios não esteroidais (AINEs)',
      'Osteoartrose de joelho direito e gastrite crônica',
      'Omeprazol 20mg em jejum',
      'Artroscopia de joelho direito (2022)',
      'Irmã com hipertensão arterial',
      'Realiza fisioterapia motora 2x por semana.',
      v_med3_id
    );
  -- Nota: v_pac4_id (Fernanda) fica intencionalmente sem anamnese para testes de cadastro inicial.

  -- --------------------------------------------------------------------------
  -- 6.7 AGENDAMENTOS (23 registros em dias úteis: histórico, dia base e semana)
  -- --------------------------------------------------------------------------
  INSERT INTO public.agendamentos (
    id, paciente_id, medico_id, data_hora_inicio, data_hora_fim, status,
    classificacao_triagem, notas_triagem, motivo_alteracao, horario_sugerido_paciente,
    cobrar_taxa_cancelamento, observacoes, atualizado_por_id
  ) VALUES
    -- HISTÓRICO CONCLUÍDO (base para consultas com/sem receituário e todos os status de receita)
    (v_ag01, v_pac1_id, v_med1_id, pg_temp.sp_ts(v_p35, TIME '09:00'), pg_temp.sp_ts(v_p35, TIME '09:30'), 'CONCLUIDO', 'POUCO_URGENTE', 'PA 140x90 mmHg na triagem', NULL, NULL, FALSE, 'Consulta cardiológica de rotina', v_med1_id),
    (v_ag02, v_pac1_id, v_med1_id, pg_temp.sp_ts(v_p22, TIME '10:30'), pg_temp.sp_ts(v_p22, TIME '11:00'), 'CONCLUIDO', 'NAO_URGENTE',   'Retorno para ajuste de medicação', NULL, NULL, FALSE, 'Avaliação de exames laboratoriais', v_med1_id),
    (v_ag03, v_pac1_id, v_med2_id, pg_temp.sp_ts(v_p12, TIME '14:00'), pg_temp.sp_ts(v_p12, TIME '14:30'), 'CONCLUIDO', 'NAO_URGENTE',   'Lesões descamativas em antebraço', NULL, NULL, FALSE, 'Avaliação dermatológica', v_med2_id),
    (v_ag04, v_pac1_id, v_med1_id, pg_temp.sp_ts(v_p5,  TIME '08:30'), pg_temp.sp_ts(v_p5,  TIME '09:00'), 'CONCLUIDO', 'POUCO_URGENTE', 'Queixa de queimação epigástrica', NULL, NULL, FALSE, 'Consulta clínica geral', v_med1_id),
    (v_ag05, v_pac1_id, v_med1_id, pg_temp.sp_ts(v_p2,  TIME '09:00'), pg_temp.sp_ts(v_p2,  TIME '09:30'), 'CONCLUIDO', 'URGENTE',       'Febre 38,1°C e odinofagia há 2 dias', NULL, NULL, FALSE, 'Atendimento agudo — dor de garganta', v_med1_id),
    (v_ag06, v_pac1_id, v_med3_id, pg_temp.sp_ts(v_p1,  TIME '10:00'), pg_temp.sp_ts(v_p1,  TIME '10:30'), 'CONCLUIDO', 'NAO_URGENTE',   'Dor lombar leve pós-treino', NULL, NULL, FALSE, 'Avaliação postural e orientações (sem receita)', v_med3_id),
    (v_ag07, v_pac2_id, v_med1_id, pg_temp.sp_ts(v_p15, TIME '15:00'), pg_temp.sp_ts(v_p15, TIME '15:30'), 'CONCLUIDO', 'POUCO_URGENTE', 'Crise de rinite persistente', NULL, NULL, FALSE, 'Acompanhamento alergológico', v_med1_id),
    (v_ag08, v_pac3_id, v_med1_id, pg_temp.sp_ts(v_p3,  TIME '11:00'), pg_temp.sp_ts(v_p3,  TIME '11:30'), 'CONCLUIDO', 'NAO_URGENTE',   'Glicemia capilar 118 mg/dL', NULL, NULL, FALSE, 'Controle semestral de diabetes', v_med1_id),
    (v_ag09, v_pac4_id, v_med2_id, pg_temp.sp_ts(v_p2,  TIME '14:00'), pg_temp.sp_ts(v_p2,  TIME '14:30'), 'CONCLUIDO', 'NAO_URGENTE',   'Avaliação de rotina preventiva', NULL, NULL, FALSE, 'Check-up dermatológico sem prescrição', v_med2_id),

    -- HISTÓRICO DE CANCELAMENTOS E FALTAS (paciente e recepção)
    (v_ag10, v_pac1_id, v_med2_id, pg_temp.sp_ts(v_p4,  TIME '16:00'), pg_temp.sp_ts(v_p4,  TIME '16:30'), 'CANCELADO',     NULL, NULL, 'Imprevisto profissional — cancelado pelo paciente com antecedência.', NULL, FALSE, 'Retorno dermatológico', v_pac1_id),
    (v_ag11, v_pac1_id, v_med3_id, pg_temp.sp_ts(v_p6,  TIME '11:00'), pg_temp.sp_ts(v_p6,  TIME '11:30'), 'FALTA_COBRADA', NULL, NULL, 'Desmarcação solicitada com menos de 2h de antecedência.', NULL, TRUE, 'Avaliação ortopédica', v_pac1_id),
    (v_ag12, v_pac5_id, v_med1_id, pg_temp.sp_ts(v_p1,  TIME '15:00'), pg_temp.sp_ts(v_p1,  TIME '15:30'), 'FALTA_COBRADA', NULL, NULL, 'Paciente não compareceu ao atendimento (tolerância > 15 min).', NULL, TRUE, 'Retorno clínico', v_rec_id),

    -- DIA ÚTIL BASE (Hoje se seg–sex, ou próxima segunda se rodado no fim de semana)
    (v_ag13, v_pac2_id, v_med1_id, pg_temp.sp_ts(v_dia_base, TIME '09:00'), pg_temp.sp_ts(v_dia_base, TIME '09:30'), 'EM_ATENDIMENTO', 'MUITO_URGENTE', 'Dispneia leve e sibilância — SatO2 96%', NULL, NULL, FALSE, 'Atendimento em curso no consultório', v_med1_id),
    (v_ag14, v_pac3_id, v_med1_id, pg_temp.sp_ts(v_dia_base, TIME '09:30'), pg_temp.sp_ts(v_dia_base, TIME '10:00'), 'CONFIRMADO',     'URGENTE',       'PA 150x95 mmHg, refere tontura matinal', NULL, NULL, FALSE, 'Check-in realizado — sala de espera', v_rec_id),
    (v_ag15, v_pac5_id, v_med1_id, pg_temp.sp_ts(v_dia_base, TIME '10:30'), pg_temp.sp_ts(v_dia_base, TIME '11:00'), 'CONFIRMADO',     'POUCO_URGENTE', 'Dor articular crônica em joelho direito', NULL, NULL, FALSE, 'Check-in realizado — traz exames de imagem', v_rec_id),
    (v_ag16, v_pac4_id, v_med1_id, pg_temp.sp_ts(v_dia_base, TIME '14:00'), pg_temp.sp_ts(v_dia_base, TIME '14:30'), 'AGENDADO',       NULL,            NULL, NULL, NULL, FALSE, 'Primeira consulta clínica — aguardando check-in', v_rec_id),
    (v_ag17, v_pac4_id, v_med2_id, pg_temp.sp_ts(v_dia_base, TIME '15:00'), pg_temp.sp_ts(v_dia_base, TIME '15:30'), 'CONFIRMADO',     'NAO_URGENTE',   'Revisão de lesões solares', NULL, NULL, FALSE, 'Paciente na recepção', v_rec_id),
    (v_ag18, v_pac5_id, v_med3_id, pg_temp.sp_ts(v_dia_base, TIME '16:00'), pg_temp.sp_ts(v_dia_base, TIME '16:30'), 'AGENDADO',       NULL,            NULL, NULL, NULL, FALSE, 'Acompanhamento pós-fisioterapia', v_rec_id),

    -- PRÓXIMOS DIAS ÚTEIS DA SEMANA (em aberto, reagendamentos solicitados e cancelamento futuro)
    (v_ag19, v_pac1_id, v_med1_id, pg_temp.sp_ts(v_d1, TIME '10:00'), pg_temp.sp_ts(v_d1, TIME '10:30'), 'AGENDADO',                 NULL, NULL, NULL, NULL, FALSE, 'Retorno cardiológico agendado pelo Portal do Paciente', v_pac1_id),
    (v_ag20, v_pac1_id, v_med2_id, pg_temp.sp_ts(v_d1, TIME '14:30'), pg_temp.sp_ts(v_d1, TIME '15:00'), 'REAGENDAMENTO_SOLICITADO', NULL, NULL, 'Reunião de trabalho no horário original; gostaria de remarcar.', pg_temp.sp_ts(v_d2, TIME '15:30'), FALSE, 'Avaliação dermatológica de retorno', v_pac1_id),
    (v_ag21, v_pac2_id, v_med3_id, pg_temp.sp_ts(v_d2, TIME '09:00'), pg_temp.sp_ts(v_d2, TIME '09:30'), 'REAGENDAMENTO_SOLICITADO', NULL, NULL, 'Conflito de agenda escolar dos filhos.', pg_temp.sp_ts(v_d3, TIME '10:00'), FALSE, 'Consulta ortopédica', v_pac2_id),
    (v_ag22, v_pac3_id, v_med1_id, pg_temp.sp_ts(v_d2, TIME '11:00'), pg_temp.sp_ts(v_d2, TIME '11:30'), 'AGENDADO',                 NULL, NULL, NULL, NULL, FALSE, 'Apresentação de curva glicêmica', v_rec_id),
    (v_ag23, v_pac4_id, v_med1_id, pg_temp.sp_ts(v_d3, TIME '16:00'), pg_temp.sp_ts(v_d3, TIME '16:30'), 'CANCELADO',                NULL, NULL, 'Viagem antecipada — cancelado pela própria paciente.', NULL, FALSE, 'Consulta de rotina', v_pac4_id);

  -- --------------------------------------------------------------------------
  -- 6.8 CONSULTAS CLÍNICAS (9 finalizadas com/sem receita + 1 em andamento)
  -- --------------------------------------------------------------------------
  INSERT INTO public.consultas (
    id, agendamento_id, paciente_id, medico_id, queixa_evolucao, diagnostico, cid_codigo, conduta_orientacoes, iniciada_em, finalizada_em
  ) VALUES
    (
      v_co01, v_ag01, v_pac1_id, v_med1_id,
      'Cefaleia occipital esporádica e pressão arterial limítrofe em medições domiciliares.',
      'Hipertensão arterial essencial leve (estágio 1)',
      'I10',
      'Iniciar terapia anti-hipertensiva oral, reduzir ingestão de sódio e manter diário pressórico por 30 dias.',
      pg_temp.sp_ts(v_p35, TIME '09:02'), pg_temp.sp_ts(v_p35, TIME '09:27')
    ),
    (
      v_co02, v_ag02, v_pac1_id, v_med1_id,
      'Retorno com exames laboratoriais evidenciando LDL discretamente elevado e PA controlada.',
      'Dislipidemia mista leve em controle clínico',
      'E78.2',
      'Associar estatina em dose baixa à noite e reavaliar perfil lipídico em 90 dias.',
      pg_temp.sp_ts(v_p22, TIME '10:33'), pg_temp.sp_ts(v_p22, TIME '10:56')
    ),
    (
      v_co03, v_ag03, v_pac1_id, v_med2_id,
      'Placas eritemato-descamativas pruriginosas em antebraço esquerdo há 10 dias.',
      'Dermatofitose superficial localizada (Tinea corporis)',
      'B35.4',
      'Aplicação tópica antifúngica por 14 dias; evitar uso de corticoides tópicos sem reavaliação.',
      pg_temp.sp_ts(v_p12, TIME '14:04'), pg_temp.sp_ts(v_p12, TIME '14:25')
    ),
    (
      v_co04, v_ag04, v_pac1_id, v_med1_id,
      'Pirose pós-prandial e desconforto epigástrico há 1 semana.',
      'Doença do refluxo gastroesofágico sem esofagite',
      'K21.9',
      'Inibidor de bomba de prótons em jejum por 28 dias, fracionamento das refeições e evitar deitar após jantar.',
      pg_temp.sp_ts(v_p5, TIME '08:31'), pg_temp.sp_ts(v_p5, TIME '08:54')
    ),
    (
      v_co05, v_ag05, v_pac1_id, v_med1_id,
      'Dor de garganta intensa, febre baixa (38,1°C) e exsudato tonsilar há 2 dias.',
      'Faringoamigdalite bacteriana aguda',
      'J03.9',
      'Antibioticoterapia oral por 7 dias, hidratação abundante e analgésico sem dipirona devido à alergia registrada em anamnese.',
      pg_temp.sp_ts(v_p2, TIME '09:03'), pg_temp.sp_ts(v_p2, TIME '09:26')
    ),
    (
      v_co06, v_ag06, v_pac1_id, v_med3_id,
      'Lombalgia mecânica leve após retorno à academia, sem irradiação ou sinais de alarme neurológico.',
      'Lombalgia mecânica inespecífica',
      'M54.5',
      'Sem necessidade de prescrição medicamentosa. Orientado fortalecimento de core, alongamento diário e compressa morna local.',
      pg_temp.sp_ts(v_p1, TIME '10:02'), pg_temp.sp_ts(v_p1, TIME '10:25')
    ),
    (
      v_co07, v_ag07, v_pac2_id, v_med1_id,
      'Espirros em salva, congestão nasal e prurido ocular em mudanças climáticas.',
      'Rinite alérgica persistente',
      'J30.4',
      'Anti-histamínico oral diário por 15 dias e lavagem nasal com soro fisiológico 0,9%.',
      pg_temp.sp_ts(v_p15, TIME '15:05'), pg_temp.sp_ts(v_p15, TIME '15:26')
    ),
    (
      v_co08, v_ag08, v_pac3_id, v_med1_id,
      'Boa adesão ao plano alimentar, HbA1c em 6,7%, sem episódios de hipoglicemia.',
      'Diabetes Mellitus tipo 2 compensado',
      'E11.9',
      'Manter esquema atual de Metformina e Sinvastatina. Retorno com novos exames em 6 meses.',
      pg_temp.sp_ts(v_p3, TIME '11:02'), pg_temp.sp_ts(v_p3, TIME '11:28')
    ),
    (
      v_co09, v_ag09, v_pac4_id, v_med2_id,
      'Avaliação preventiva de nevos melanocíticos por dermatoscopia; lesões de aspecto benigno.',
      'Exame dermatológico preventivo sem alterações patológicas',
      'Z00.0',
      'Sem prescrição de fármacos. Orientada fotoproteção diária e revisão dermatológica anual.',
      pg_temp.sp_ts(v_p2, TIME '14:01'), pg_temp.sp_ts(v_p2, TIME '14:22')
    ),
    -- Consulta EM ANDAMENTO no dia base (pronta para finalizar/prescrever no Consultório do Dr. Henrique)
    (
      v_co10, v_ag13, v_pac2_id, v_med1_id,
      'Paciente relata tosse seca e chiado leve no peito desde ontem à noite após exposição à poeira.',
      NULL,
      NULL,
      NULL,
      pg_temp.sp_ts(v_dia_base, TIME '09:04'), NULL
    );

  -- --------------------------------------------------------------------------
  -- 6.9 RECEITUÁRIOS (todos os 5 status + itens do estoque e farmácia externa)
  -- --------------------------------------------------------------------------
  INSERT INTO public.receituarios (
    id, consulta_id, paciente_id, medico_id, emitido_em, validade_ate, status,
    observacoes_gerais, motivo_solicitacao_paciente, justificativa_medico, liberado_retroativamente_em
  ) VALUES
    -- 1) VENCIDO (Lucas) -> testa trava de impressão e botão "Solicitar Reemissão"
    (
      v_rx01, v_co01, v_pac1_id, v_med1_id,
      pg_temp.sp_ts(v_p35, TIME '09:25'), pg_temp.sp_ts(v_p35, TIME '09:25') + INTERVAL '30 days',
      'VENCIDO',
      'Uso contínuo — aferir pressão arterial antes da próxima consulta.',
      NULL, NULL, NULL
    ),
    -- 2) REEMISSAO_SOLICITADA (Lucas -> pendente na fila do Dr. Henrique)
    (
      v_rx02, v_co02, v_pac1_id, v_med1_id,
      pg_temp.sp_ts(v_p22, TIME '10:54'), pg_temp.sp_ts(v_p22, TIME '10:54') + INTERVAL '15 days',
      'REEMISSAO_SOLICITADA',
      'Tomar preferencialmente após o jantar.',
      'Não consegui retirar a medicação antes do vencimento por viagem a trabalho.',
      NULL, NULL
    ),
    -- 3) RECUSADO (Lucas -> recusado pela Dra. Beatriz com justificativa clínica)
    (
      v_rx03, v_co03, v_pac1_id, v_med2_id,
      pg_temp.sp_ts(v_p12, TIME '14:24'), pg_temp.sp_ts(v_p12, TIME '14:24') + INTERVAL '10 days',
      'RECUSADO',
      'Uso tópico exclusivamente sobre a área afetada.',
      'As manchas voltaram levemente, gostaria de repetir a pomada.',
      'Necessária reavaliação presencial da lesão antes de novo ciclo antifúngico.',
      NULL
    ),
    -- 4) REEMITIDO (Lucas -> aprovado retroativamente pelo Dr. Henrique, válido p/ PDF)
    (
      v_rx04, v_co04, v_pac1_id, v_med1_id,
      pg_temp.sp_ts(v_p5, TIME '08:52'), NOW() + INTERVAL '25 days',
      'REEMITIDO',
      'Ingerir 30 minutos antes do café da manhã.',
      'Receita extraviada antes da compra na farmácia.',
      'Reemissão autorizada para conclusão do tratamento gástrico de 28 dias.',
      NOW() - INTERVAL '1 day'
    ),
    -- 5) ATIVO (Lucas -> válido p/ PDF, com itens do estoque + 1 item externo)
    (
      v_rx05, v_co05, v_pac1_id, v_med1_id,
      pg_temp.sp_ts(v_p2, TIME '09:24'), NOW() + INTERVAL '28 days',
      'ATIVO',
      'Atenção: evitar Dipirona (alergia registrada em anamnese). Retornar se febre persistir após 72h.',
      NULL, NULL, NULL
    ),
    -- 6) REEMISSAO_SOLICITADA (Mariana -> 2ª pendência na fila do Dr. Henrique)
    (
      v_rx06, v_co07, v_pac2_id, v_med1_id,
      pg_temp.sp_ts(v_p15, TIME '15:24'), pg_temp.sp_ts(v_p15, TIME '15:24') + INTERVAL '10 days',
      'REEMISSAO_SOLICITADA',
      'Associar lavagem nasal diária.',
      'Crise alérgica retornou com o tempo seco e a receita expirou.',
      NULL, NULL
    ),
    -- 7) ATIVO (Carlos -> uso contínuo válido)
    (
      v_rx07, v_co08, v_pac3_id, v_med1_id,
      pg_temp.sp_ts(v_p3, TIME '11:25'), NOW() + INTERVAL '87 days',
      'ATIVO',
      'Receita de uso contínuo válida por 90 dias.',
      NULL, NULL, NULL
    );

  INSERT INTO public.receituario_itens (
    id, receituario_id, medicamento_id, medicamento_nome, dosagem, frequencia, duracao_dias, instrucoes
  ) VALUES
    -- Rx 1 (Vencido - Lucas)
    ('ffffffff-0001-0001-0001-000000000001', v_rx01, v_m03, 'Losartana Potássica 50mg',      '1 comprimido (50mg)',   'A cada 24 horas',               30, 'Tomar pela manhã em jejum.'),
    -- Rx 2 (Reemissão solicitada - Lucas)
    ('ffffffff-0001-0001-0001-000000000002', v_rx02, v_m10, 'Sinvastatina 20mg',             '1 comprimido (20mg)',   '1x ao dia à noite',             60, 'Tomar após o jantar.'),
    -- Rx 3 (Recusado - Lucas)
    ('ffffffff-0001-0001-0001-000000000003', v_rx03, v_m13, 'Cetoconazol Creme 20mg/g',      'Camada fina tópica',    '2x ao dia (manhã e noite)',     14, 'Lavar e secar bem a região antes da aplicação.'),
    -- Rx 4 (Reemitido - Lucas)
    ('ffffffff-0001-0001-0001-000000000004', v_rx04, v_m04, 'Omeprazol 20mg',                '1 cápsula (20mg)',      '1x ao dia em jejum',            28, 'Aguardar 30 minutos para se alimentar.'),
    -- Rx 5 (Ativo - Lucas: 2 itens do estoque + 1 item externo sem medicamento_id)
    ('ffffffff-0001-0001-0001-000000000005', v_rx05, v_m01, 'Amoxicilina 500mg',             '1 cápsula (500mg)',     'A cada 8 horas',                 7, 'Completar os 7 dias mesmo após melhora dos sintomas.'),
    ('ffffffff-0001-0001-0001-000000000006', v_rx05, v_m07, 'Paracetamol 750mg',             '1 comprimido (750mg)',  'A cada 6 horas se febre ou dor', 4, 'Uso apenas sintomático (substitui Dipirona).'),
    ('ffffffff-0001-0001-0001-000000000007', v_rx05, NULL,  'Soro Fisiológico 0,9% Spray Nasal (Farmácia Externa)', '2 jatos por narina', 'A cada 6 horas', 7, 'Uso livre para conforto das vias aéreas.'),
    -- Rx 6 (Reemissão solicitada - Mariana)
    ('ffffffff-0001-0001-0001-000000000008', v_rx06, v_m11, 'Loratadina 10mg',               '1 comprimido (10mg)',   '1x ao dia',                     15, 'Preferencialmente no período noturno.'),
    -- Rx 7 (Ativo - Carlos)
    ('ffffffff-0001-0001-0001-000000000009', v_rx07, v_m09, 'Cloridrato de Metformina 850mg', '1 comprimido (850mg)', 'A cada 12 horas',               90, 'Tomar durante o café da manhã e o jantar.'),
    ('ffffffff-0001-0001-0001-000000000010', v_rx07, v_m10, 'Sinvastatina 20mg',             '1 comprimido (20mg)',   '1x ao dia à noite',             90, 'Uso contínuo.');
END $$;

NOTIFY pgrst, 'reload schema';
