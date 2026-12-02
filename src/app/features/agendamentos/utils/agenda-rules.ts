import { Agendamento, AgendaSlot, AgendaTurno } from '../models/agendamento.model';

export const SLOT_DURATION_MINUTES = 30;
export const MIN_ADVANCE_MINUTES = 120;
export const OVERDUE_TOLERANCE_MINUTES = 15;
export const OVERDUE_NO_SHOW_DEFAULT_REASON =
  'Não compareceu ao horário agendado (tolerância de 15 min excedida)';

interface SlotTemplate {
  turno: AgendaTurno;
  horaInicio: string;
  horaFim: string;
}

function buildShiftTemplates(
  turno: AgendaTurno,
  startHour: number,
  startMinute: number,
  endHour: number,
  endMinute: number,
): SlotTemplate[] {
  const templates: SlotTemplate[] = [];
  let cursor = startHour * 60 + startMinute;
  const limit = endHour * 60 + endMinute;

  while (cursor + SLOT_DURATION_MINUTES <= limit) {
    const next = cursor + SLOT_DURATION_MINUTES;

    templates.push({
      turno,
      horaInicio: formatMinutes(cursor),
      horaFim: formatMinutes(next),
    });
    cursor = next;
  }

  return templates;
}

function formatMinutes(totalMinutes: number): string {
  const h = String(Math.floor(totalMinutes / 60)).padStart(2, '0');
  const m = String(totalMinutes % 60).padStart(2, '0');
  return `${h}:${m}`;
}

export const CLINIC_SLOT_TEMPLATES: SlotTemplate[] = [
  ...buildShiftTemplates('MANHA', 8, 0, 12, 0),
  ...buildShiftTemplates('TARDE', 13, 30, 19, 0),
];

export function isWeekend(date: Date): boolean {
  const day = date.getDay();
  return day === 0 || day === 6;
}

export function normalizeLocalDate(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

export function getNextBusinessDay(from: Date = new Date()): Date {
  const cursor = normalizeLocalDate(from);
  while (isWeekend(cursor)) {
    cursor.setDate(cursor.getDate() + 1);
  }
  return cursor;
}

export function toLocalDateKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseLocalDateKey(key: string): Date {
  const [year, month, day] = key.split('-').map(Number);
  return new Date(year ?? 2026, (month ?? 1) - 1, day ?? 1);
}

export function toLocalTimeKey(date: Date): string {
  const h = String(date.getHours()).padStart(2, '0');
  const m = String(date.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

export function buildSlotRange(date: Date, horaInicio: string): { start: Date; end: Date } {
  const [hour, minute] = horaInicio.split(':').map(Number);
  const start = new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate(),
    hour ?? 0,
    minute ?? 0,
    0,
    0,
  );
  const end = new Date(start.getTime() + SLOT_DURATION_MINUTES * 60_000);
  return { start, end };
}

export function isActiveSlotStatus(status: Agendamento['status']): boolean {
  return status !== 'CANCELADO' && status !== 'FALTA_COBRADA';
}

export function isWithinAdvanceLimit(slotStart: Date, now: Date = new Date()): boolean {
  return slotStart.getTime() - now.getTime() >= MIN_ADVANCE_MINUTES * 60_000;
}

export function willChargeCancellationFee(
  appointmentStartIso: string,
  now: Date = new Date(),
): boolean {
  const startMs = new Date(appointmentStartIso).getTime();
  return startMs - now.getTime() < MIN_ADVANCE_MINUTES * 60_000;
}

export type SlotValidationResult = { valid: true; reason: null } | { valid: false; reason: string };

export function validateAppointmentSlot(
  slotStart: Date,
  now: Date = new Date(),
): SlotValidationResult {
  if (Number.isNaN(slotStart.getTime())) {
    return { valid: false, reason: 'Informe uma data e horário válidos.' };
  }

  if (isWeekend(slotStart)) {
    return {
      valid: false,
      reason: 'Não há atendimento aos finais de semana (sábado e domingo). Escolha um dia útil.',
    };
  }

  const timeKey = toLocalTimeKey(slotStart);
  const matchesClinicSlot = CLINIC_SLOT_TEMPLATES.some((tpl) => tpl.horaInicio === timeKey);
  if (!matchesClinicSlot) {
    return {
      valid: false,
      reason: 'Horário fora dos turnos clínicos (08:00–12:00 e 13:30–19:00, intervalos de 30 min).',
    };
  }

  if (!isWithinAdvanceLimit(slotStart, now)) {
    return {
      valid: false,
      reason: 'Agendamentos exigem antecedência mínima de 2 horas a partir do horário atual.',
    };
  }

  return { valid: true, reason: null };
}

export function generateDaySlots(
  date: Date,
  agendamentos: Agendamento[],
  medicoId: string | null,
  now: Date = new Date(),
): AgendaSlot[] {
  const targetDayKey = toLocalDateKey(date);
  const weekend = isWeekend(date);

  const dayBookings = agendamentos.filter((ag) => {
    if (medicoId && ag.medico_id !== medicoId) return false;
    return toLocalDateKey(new Date(ag.data_hora_inicio)) === targetDayKey;
  });

  return CLINIC_SLOT_TEMPLATES.map((tpl) => {
    const { start, end } = buildSlotRange(date, tpl.horaInicio);

    const matchingBookings = dayBookings.filter(
      (ag) => toLocalTimeKey(new Date(ag.data_hora_inicio)) === tpl.horaInicio,
    );

    const activeBooking = matchingBookings.find((ag) => isActiveSlotStatus(ag.status)) ?? null;
    const historicoCancelados = matchingBookings.filter((ag) => !isActiveSlotStatus(ag.status));

    if (activeBooking) {
      return {
        key: `${targetDayKey}_${tpl.horaInicio}`,
        turno: tpl.turno,
        horaInicio: tpl.horaInicio,
        horaFim: tpl.horaFim,
        inicioIso: start.toISOString(),
        fimIso: end.toISOString(),
        state: 'OCUPADO',
        agendamento: activeBooking,
        historicoCancelados,
        motivoIndisponibilidade: null,
      };
    }

    if (weekend) {
      return {
        key: `${targetDayKey}_${tpl.horaInicio}`,
        turno: tpl.turno,
        horaInicio: tpl.horaInicio,
        horaFim: tpl.horaFim,
        inicioIso: start.toISOString(),
        fimIso: end.toISOString(),
        state: 'FIM_DE_SEMANA',
        agendamento: null,
        historicoCancelados,
        motivoIndisponibilidade: 'Sem atendimento aos finais de semana.',
      };
    }

    if (!isWithinAdvanceLimit(start, now)) {
      return {
        key: `${targetDayKey}_${tpl.horaInicio}`,
        turno: tpl.turno,
        horaInicio: tpl.horaInicio,
        horaFim: tpl.horaFim,
        inicioIso: start.toISOString(),
        fimIso: end.toISOString(),
        state: 'INDISPONIVEL_ANTECEDENCIA',
        agendamento: null,
        historicoCancelados,
        motivoIndisponibilidade: 'Exige antecedência mínima de 2 horas.',
      };
    }

    return {
      key: `${targetDayKey}_${tpl.horaInicio}`,
      turno: tpl.turno,
      horaInicio: tpl.horaInicio,
      horaFim: tpl.horaFim,
      inicioIso: start.toISOString(),
      fimIso: end.toISOString(),
      state: 'DISPONIVEL',
      agendamento: null,
      historicoCancelados,
      motivoIndisponibilidade: null,
    };
  });
}

export function getOverdueMinutes(
  agendamento: Pick<Agendamento, 'status' | 'data_hora_inicio'>,
  now: Date = new Date(),
): number | null {
  if (agendamento.status !== 'AGENDADO') return null;

  const startMs = new Date(agendamento.data_hora_inicio).getTime();
  if (Number.isNaN(startMs)) return null;

  const diffMinutes = Math.floor((now.getTime() - startMs) / 60_000);
  return diffMinutes >= OVERDUE_TOLERANCE_MINUTES ? diffMinutes : null;
}

export function isAppointmentOverdue(
  agendamento: Pick<Agendamento, 'status' | 'data_hora_inicio'>,
  now: Date = new Date(),
): boolean {
  return getOverdueMinutes(agendamento, now) !== null;
}

export function formatOverdueLabel(overdueMinutes: number): string {
  if (overdueMinutes >= 1440) {
    const days = Math.floor(overdueMinutes / 1440);
    return days === 1 ? 'Atrasado há 1 dia' : `Atrasado há ${days} dias`;
  }

  if (overdueMinutes >= 60) {
    const hours = Math.floor(overdueMinutes / 60);
    const mins = overdueMinutes % 60;
    return mins > 0 ? `Atrasado há ${hours}h ${mins}min` : `Atrasado há ${hours}h`;
  }

  return `Atrasado há ${overdueMinutes} min`;
}
