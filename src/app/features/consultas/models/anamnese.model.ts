export const TIPO_SANGUINEO_OPTIONS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'] as const;

export type TipoSanguineo = (typeof TIPO_SANGUINEO_OPTIONS)[number];

export interface Anamnese {
  id: string;
  paciente_id: string;
  tipo_sanguineo: TipoSanguineo | null;
  alergias: string | null;
  condicoes_cronicas: string | null;
  medicacoes_uso_continuo: string | null;
  cirurgias_previas: string | null;
  historico_familiar: string | null;
  observacoes_gerais: string | null;
  atualizado_por_id: string | null;
  criado_em: string;
  atualizado_em: string;
  atualizado_por?: {
    id: string;
    nome_completo: string;
    especialidade: string | null;
  } | null;
}

export interface AnamneseFormModel {
  tipo_sanguineo: string;
  alergias: string;
  condicoes_cronicas: string;
  medicacoes_uso_continuo: string;
  cirurgias_previas: string;
  historico_familiar: string;
  observacoes_gerais: string;
}

export function isTipoSanguineo(value: string): value is TipoSanguineo {
  return (TIPO_SANGUINEO_OPTIONS as readonly string[]).includes(value);
}

export function hasAnamneseContent(model: AnamneseFormModel): boolean {
  return Boolean(
    model.tipo_sanguineo.trim() ||
    model.alergias.trim() ||
    model.condicoes_cronicas.trim() ||
    model.medicacoes_uso_continuo.trim() ||
    model.cirurgias_previas.trim() ||
    model.historico_familiar.trim() ||
    model.observacoes_gerais.trim(),
  );
}
