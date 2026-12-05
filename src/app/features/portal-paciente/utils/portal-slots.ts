import { parseLocalDateKey, toLocalTimeKey } from '../../agendamentos/utils/agenda-rules';
import { HorarioOcupadoSlot, PatientTimeOption } from '../models/portal-paciente.model';

const MORNING_STARTS = ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30'];
const AFTERNOON_STARTS = [
  '13:30',
  '14:00',
  '14:30',
  '15:00',
  '15:30',
  '16:00',
  '16:30',
  '17:00',
  '17:30',
  '18:00',
  '18:30',
];

const MIN_ADVANCE_MS = 2 * 60 * 60 * 1000;
const SLOT_DURATION_MINUTES = 30;

function addThirtyMinutes(horaInicio: string): string {
  const [h, m] = horaInicio.split(':').map(Number);
  const total = (h ?? 0) * 60 + (m ?? 0) + SLOT_DURATION_MINUTES;
  const endH = String(Math.floor(total / 60)).padStart(2, '0');
  const endM = String(total % 60).padStart(2, '0');

  return `${endH}:${endM}`;
}

export function buildDayRangeIso(dateKey: string): {
  inicio: string;
  fim: string;
} {
  const local = parseLocalDateKey(dateKey);
  const start = new Date(local.getFullYear(), local.getMonth(), local.getDate(), 0, 0, 0, 0);
  const end = new Date(local.getFullYear(), local.getMonth(), local.getDate() + 1, 0, 0, 0, 0);

  return { inicio: start.toISOString(), fim: end.toISOString() };
}

export function buildSlotIsoRange(
  dateKey: string,
  horaInicio: string,
): { data_hora_inicio: string; data_hora_fim: string } {
  const local = parseLocalDateKey(dateKey);
  const [h, m] = horaInicio.split(':').map(Number);
  const start = new Date(
    local.getFullYear(),
    local.getMonth(),
    local.getDate(),
    h ?? 0,
    m ?? 0,
    0,
    0,
  );
  const end = new Date(start.getTime() + SLOT_DURATION_MINUTES * 60_000);

  return {
    data_hora_inicio: start.toISOString(),
    data_hora_fim: end.toISOString(),
  };
}

export function buildAvailablePatientSlots(
  dateKey: string,
  ocupados: readonly HorarioOcupadoSlot[],
  now: Date = new Date(),
): PatientTimeOption[] {
  if (!dateKey) return [];

  const localDate = parseLocalDateKey(dateKey);
  const weekDay = localDate.getDay();
  if (weekDay === 0 || weekDay === 6) return [];

  const occupiedKeys = new Set(
    ocupados
      .map((slot) => new Date(slot.data_hora_inicio))
      .filter((d) => !Number.isNaN(d.getTime()))
      .map((d) => toLocalTimeKey(d)),
  );

  const minAllowedMs = now.getTime() + MIN_ADVANCE_MS;

  const toOptions = (starts: readonly string[], turno: 'MANHA' | 'TARDE'): PatientTimeOption[] =>
    starts
      .filter((hora) => {
        if (occupiedKeys.has(hora)) return false;
        const [h, m] = hora.split(':').map(Number);
        const slotDate = new Date(
          localDate.getFullYear(),
          localDate.getMonth(),
          localDate.getDate(),
          h ?? 0,
          m ?? 0,
          0,
          0,
        );
        return slotDate.getTime() >= minAllowedMs;
      })
      .map((horaInicio) => ({
        horaInicio,
        horaFim: addThirtyMinutes(horaInicio),
        turno,
      }));

  return [...toOptions(MORNING_STARTS, 'MANHA'), ...toOptions(AFTERNOON_STARTS, 'TARDE')];
}
