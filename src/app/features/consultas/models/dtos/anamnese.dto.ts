import { TipoSanguineo } from '../anamnese.model';

export interface UpsertAnamneseDto {
  tipo_sanguineo: TipoSanguineo | null;
  alergias: string | null;
  condicoes_cronicas: string | null;
  medicacoes_uso_continuo: string | null;
  cirurgias_previas: string | null;
  historico_familiar: string | null;
  observacoes_gerais: string | null;
}
