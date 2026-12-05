import { buildAvailablePatientSlots, buildSlotIsoRange } from './portal-slots';

describe('portal-slots', () => {
  it('retorna vazio para fins de semana', () => {
    const slots = buildAvailablePatientSlots('2026-12-05', [], new Date(2026, 11, 4, 8, 0));
    expect(slots).toEqual([]);
  });

  it('filtra horários ocupados e respeita antecedência mínima de 2 horas', () => {
    const now = new Date(2026, 11, 7, 9, 10); // Segunda 07/12 às 09:10 -> mínimo 11:10
    const ocupado14 = buildSlotIsoRange('2026-12-07', '14:00');

    const slots = buildAvailablePatientSlots('2026-12-07', [ocupado14], now);

    expect(slots.some((s) => s.horaInicio === '11:00')).toBe(false);
    expect(slots.some((s) => s.horaInicio === '11:30')).toBe(true);
    expect(slots.some((s) => s.horaInicio === '14:00')).toBe(false);
    expect(slots.some((s) => s.horaInicio === '14:30')).toBe(true);
  });
});
