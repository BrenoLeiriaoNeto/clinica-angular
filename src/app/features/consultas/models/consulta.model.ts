export interface Consulta {
  id: string;
  agendamento_id: string;
  paciente_id: string;
  medico_id: string;
  queixa_evolucao: string | null;
  diagnostico: string | null;
  cid_codigo: string | null;
  conduta_orientacoes: string | null;
  iniciada_em: string;
  finalizada_em: string | null;
  criado_em: string;
  atualizado_em: string;
  medico?: {
    id: string;
    nome_completo: string;
    especialidade: string | null;
    documento: string | null;
  } | null;
}

export interface DiagnosticoFormModel {
  queixa_evolucao: string;
  diagnostico: string;
  cid_codigo: string;
  conduta_orientacoes: string;
}

export function formatPatientAge(
  dataNascimento: string | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!dataNascimento) return null;

  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dataNascimento.trim());
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (Number.isNaN(year) || Number.isNaN(month) || Number.isNaN(day)) return null;

  let age = now.getFullYear() - year;
  const currentMonth = now.getMonth() + 1;
  if (currentMonth < month || (currentMonth === month && now.getDate() < day)) {
    age -= 1;
  }

  if (age < 0 || age > 130) return null;
  return age === 1 ? '1 ano' : `${age} anos`;
}
