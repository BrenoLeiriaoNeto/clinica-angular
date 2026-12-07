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
-- 6. SEED INICIAL: 4 USUÁRIOS (1 POR ROLE) + DADOS DEMONSTRATIVOS
-- Senha padrão para todos os usuários de teste: Clinica@2026
-- ============================================================================

DO $$
DECLARE
v_rec_id UUID := '11111111-1111-1111-1111-111111111111';
  v_med_id UUID := '22222222-2222-2222-2222-222222222222';
  v_est_id UUID := '33333333-3333-3333-3333-333333333333';
  v_pac_id UUID := '44444444-4444-4444-4444-444444444444';
  v_med2_id UUID := '55555555-5555-5555-5555-555555555555';
  v_pw_hash TEXT := crypt('Clinica@2026', gen_salt('bf'));
BEGIN
  -- Inserção segura em auth.users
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
      '00000000-0000-0000-0000-000000000000', v_med_id, 'authenticated', 'authenticated',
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
      '00000000-0000-0000-0000-000000000000', v_pac_id, 'authenticated', 'authenticated',
      'paciente@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Lucas Mendes","role":"PACIENTE","document":"***.482.910-**"}',
      NOW(), NOW(), '', '', '', ''
    ),
    (
      '00000000-0000-0000-0000-000000000000', v_med2_id, 'authenticated', 'authenticated',
      'dra.beatriz@medicore.com', v_pw_hash, NOW(),
      '{"provider":"email","providers":["email"]}',
      '{"full_name":"Dra. Beatriz Alencar","role":"MEDICO","document":"CRM-SP 192.410"}',
      NOW(), NOW(), '', '', '', ''
    )
  ON CONFLICT (id) DO NOTHING;

-- Inserção em auth.identities (obrigatório para login por e-mail/senha no GoTrue)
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
WHERE u.id IN (v_rec_id, v_med_id, v_est_id, v_pac_id, v_med2_id)
  ON CONFLICT (provider, provider_id) DO NOTHING;

-- Espelhamento em public.perfis
INSERT INTO public.perfis (id, email, nome_completo, role, documento, especialidade, telefone)
VALUES
  (v_rec_id, 'recepcao@medicore.com', 'Camila Andrade', 'RECEPCIONISTA', 'MAT-1042', NULL, '(11) 98811-2233'),
  (v_med_id, 'medico@medicore.com', 'Dr. Henrique Vasconcelos', 'MEDICO', 'CRM-SP 148.920', 'Clínica Geral / Cardiologia', '(11) 97744-5566'),
  (v_est_id, 'estoque@medicore.com', 'Roberto Nogueira', 'GERENTE_ESTOQUE', 'MAT-2088', NULL, '(11) 96633-4455'),
  (v_pac_id, 'paciente@medicore.com', 'Lucas Mendes', 'PACIENTE', '***.482.910-**', NULL, '(11) 99123-4567'),
  (v_med2_id, 'dra.beatriz@medicore.com', 'Dra. Beatriz Alencar', 'MEDICO', 'CRM-SP 192.410', 'Dermatologia', '(11) 99555-1212')
  ON CONFLICT (id) DO NOTHING;
END $$;

-- Seed de Medicamentos (inclui itens < 50 para testar status REPOSICAO e 1 descontinuado)
INSERT INTO public.medicamentos (id, codigo_sku, nome, principio_ativo, unidade_medida, quantidade_atual, ativo)
VALUES
  ('aaaaaaaa-0001-0001-0001-000000000001', 'MED-001', 'Amoxicilina 500mg', 'Amoxicilina Tri-hidratada', 'Caixa c/ 21 caps', 32, TRUE),
  ('aaaaaaaa-0001-0001-0001-000000000002', 'MED-002', 'Dipirona Monoidratada 1g', 'Dipirona Sódica', 'Caixa c/ 10 comp', 140, TRUE),
  ('aaaaaaaa-0001-0001-0001-000000000003', 'MED-003', 'Losartana Potássica 50mg', 'Losartana Potássica', 'Caixa c/ 30 comp', 18, TRUE),
  ('aaaaaaaa-0001-0001-0001-000000000004', 'MED-004', 'Omeprazol 20mg', 'Omeprazol', 'Frasco c/ 28 caps', 85, TRUE),
  ('aaaaaaaa-0001-0001-0001-000000000005', 'MED-005', 'Nimesulida 100mg (Descontinuado)', 'Nimesulida', 'Caixa c/ 12 comp', 0, FALSE)
  ON CONFLICT (codigo_sku) DO NOTHING;

-- Seed de Auditoria de Estoque
INSERT INTO public.estoque_movimentacoes (
  id, medicamento_id, tipo, quantidade_anterior, quantidade_movimentada, quantidade_posterior,
  gerente_responsavel_id, medico_solicitante_id, observacao
) VALUES (
           'bbbbbbbb-0001-0001-0001-000000000001',
           'aaaaaaaa-0001-0001-0001-000000000001',
           'SAIDA',
           50,
           18,
           32,
           '33333333-3333-3333-3333-333333333333',
           '22222222-2222-2222-2222-222222222222',
           'Dispensação ambulatorial - estoque entrou em alerta de reposição (< 50)'
         ) ON CONFLICT (id) DO NOTHING;

-- Seed de Consultas Passadas e Receituários (1 Válido + 1 Vencido para teste de bloqueio)
INSERT INTO public.agendamentos (
  id, paciente_id, medico_id, data_hora_inicio, data_hora_fim, status, observacoes
) VALUES
    (
      'cccccccc-0001-0001-0001-000000000001',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      NOW() - INTERVAL '45 days',
      NOW() - INTERVAL '45 days' + INTERVAL '30 minutes',
      'CONCLUIDO',
      'Consulta de rotina cardiológica'
    ),
    (
      'cccccccc-0001-0001-0001-000000000002',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      NOW() - INTERVAL '3 days',
      NOW() - INTERVAL '3 days' + INTERVAL '30 minutes',
      'CONCLUIDO',
      'Retorno e avaliação de exames'
    )
  ON CONFLICT (id) DO NOTHING;

INSERT INTO public.consultas (
  id, agendamento_id, paciente_id, medico_id, queixa_evolucao, diagnostico, cid_codigo, conduta_orientacoes, iniciada_em, finalizada_em
) VALUES
    (
      'dddddddd-0001-0001-0001-000000000001',
      'cccccccc-0001-0001-0001-000000000001',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      'Cefaleia e pressão arterial limítrofe',
      'Hipertensão arterial essencial leve',
      'I10',
      'Iniciar terapia medicamentosa e monitoramento residencial da PA.',
      NOW() - INTERVAL '45 days',
      NOW() - INTERVAL '45 days' + INTERVAL '25 minutes'
    ),
    (
      'dddddddd-0001-0001-0001-000000000002',
      'cccccccc-0001-0001-0001-000000000002',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      'Dor de garganta e febre baixa há 2 dias',
      'Faringoamigdalite bacteriana aguda',
      'J03.9',
      'Antibioticoterapia por 7 dias e sintomáticos.',
      NOW() - INTERVAL '3 days',
      NOW() - INTERVAL '3 days' + INTERVAL '25 minutes'
    )
  ON CONFLICT (id) DO NOTHING;

-- Receituário 1: VENCIDO (para testar trava de impressão e solicitação retroativa)
-- Receituário 2: ATIVO (válido por mais 27 dias)
INSERT INTO public.receituarios (
  id, consulta_id, paciente_id, medico_id, emitido_em, validade_ate, status
) VALUES
    (
      'eeeeeeee-0001-0001-0001-000000000001',
      'dddddddd-0001-0001-0001-000000000001',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      NOW() - INTERVAL '45 days',
      NOW() - INTERVAL '15 days',
      'VENCIDO'
    ),
    (
      'eeeeeeee-0001-0001-0001-000000000002',
      'dddddddd-0001-0001-0001-000000000002',
      '44444444-4444-4444-4444-444444444444',
      '22222222-2222-2222-2222-222222222222',
      NOW() - INTERVAL '3 days',
      NOW() + INTERVAL '27 days',
      'ATIVO'
    )
  ON CONFLICT (id) DO NOTHING;

-- Seed de itens do receituario
INSERT INTO public.receituario_itens (
  id, receituario_id, medicamento_id, medicamento_nome, dosagem, frequencia, duracao_dias, instrucoes
) VALUES
    (
      'ffffffff-0001-0001-0001-000000000001',
      'eeeeeeee-0001-0001-0001-000000000001',
      'aaaaaaaa-0001-0001-0001-000000000003',
      'Losartana Potássica 50mg',
      '1 comprimido (50mg)',
      'A cada 24 horas',
      30,
      'Tomar pela manhã em jejum.'
    ),
    (
      'ffffffff-0001-0001-0001-000000000002',
      'eeeeeeee-0001-0001-0001-000000000002',
      'aaaaaaaa-0001-0001-0001-000000000001',
      'Amoxicilina 500mg',
      '1 cápsula (500mg)',
      'A cada 8 horas',
      7,
      'Completar os 7 dias mesmo após melhora dos sintomas.'
    ),
    (
      'ffffffff-0001-0001-0001-000000000003',
      'eeeeeeee-0001-0001-0001-000000000002',
      'aaaaaaaa-0001-0001-0001-000000000002',
      'Dipirona Monoidratada 1g',
      '1 comprimido (1g)',
      'A cada 6 horas se febre ou dor',
      3,
      'Uso apenas sintomático.'
    )
  ON CONFLICT (id) DO NOTHING;

-- Seed de anamnese
INSERT INTO public.anamneses (
  paciente_id,
  tipo_sanguineo,
  alergias,
  condicoes_cronicas,
  medicacoes_uso_continuo,
  cirurgias_previas,
  historico_familiar,
  observacoes_gerais,
  atualizado_por_id
)
SELECT
  p.id,
  'O+',
  'Dipirona sódica (urticária leve)',
  'Hipertensão arterial estágio 1 controlada',
  'Losartana Potássica 50mg — 1x ao dia pela manhã',
  'Apendicectomia (2016), sem intercorrências',
  'Pai hipertenso; mãe com hipotireoidismo',
  'Pratica caminhada 3x por semana. Nega tabagismo.',
  m.id
FROM public.perfis p
CROSS JOIN LATERAL (
  SELECT id FROM public.perfis WHERE role = 'MEDICO' ORDER BY criado_em ASC LIMIT 1
) m
WHERE p.email = 'paciente@medicore.com'
ON CONFLICT (paciente_id) DO NOTHING;

NOTIFY pgrst, 'reload schema';
