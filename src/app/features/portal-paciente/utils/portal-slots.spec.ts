import { buildAvailablePatientSlots, buildDayRangeIso, buildSlotIsoRange } from './portal-slots';

describe('portal-slots', () => {
  it('retorna vazio para fins de semana e data vazia', () => {
    expect(buildAvailablePatientSlots('', [], new Date(2026, 11, 4, 8, 0))).toEqual([]);
    expect(buildAvailablePatientSlots('2026-12-05', [], new Date(2026, 11, 4, 8, 0))).toEqual([]);
    expect(buildAvailablePatientSlots('2026-12-06', [], new Date(2026, 11, 4, 8, 0))).toEqual([]);
  });

  it('filtra horários ocupados, ignora datas inválidas e respeita antecedência mínima de 2 horas', () => {
    const now = new Date(2026, 11, 7, 9, 10); // Segunda 07/12 às 09:10 -> mínimo 11:10
    const ocupado14 = buildSlotIsoRange('2026-12-07', '14:00');
    const ocupadoInvalido = { data_hora_inicio: 'data-invalida', data_hora_fim: 'data-invalida' };

    const slots = buildAvailablePatientSlots('2026-12-07', [ocupado14, ocupadoInvalido], now);

    expect(slots.some((s) => s.horaInicio === '11:00')).toBe(false);
    expect(slots.some((s) => s.horaInicio === '11:30')).toBe(true);
    expect(slots.some((s) => s.horaInicio === '14:00')).toBe(false);
    expect(slots.some((s) => s.horaInicio === '14:30')).toBe(true);
  });

  it('retorna todos os 19 horários de um dia útil futuro divididos entre manhã e tarde e gera intervalo ISO do dia', () => {
    const slots = buildAvailablePatientSlots('2026-12-08', [], new Date(2026, 11, 7, 8, 0));
    expect(slots.length).toBe(19);
    expect(slots.filter((s) => s.turno === 'MANHA').length).toBe(8);
    expect(slots.filter((s) => s.turno === 'TARDE').length).toBe(11);
    expect(slots[0]).toEqual({ horaInicio: '08:00', horaFim: '08:30', turno: 'MANHA' });
    expect(slots[slots.length - 1]).toEqual({
      horaInicio: '18:30',
      horaFim: '19:00',
      turno: 'TARDE',
    });

    const dayRange = buildDayRangeIso('2026-12-08');
    const diffHours =
      (new Date(dayRange.fim).getTime() - new Date(dayRange.inicio).getTime()) / 3_600_000;
    expect(diffHours).toBe(24);
  });

  it('retorna vazio quando já passou do horário limite no dia e valida duração exata de 30 min em buildSlotIsoRange', () => {
    // Mesmo dia às 17:00 -> antecedência mínima 19:00 -> nenhum slot (último começa 18:30)
    expect(buildAvailablePatientSlots('2026-12-08', [], new Date(2026, 11, 8, 17, 0))).toEqual([]);

    // Data no passado -> todos os slots bloqueados
    expect(buildAvailablePatientSlots('2026-12-07', [], new Date(2026, 11, 8, 8, 0))).toEqual([]);

    const range = buildSlotIsoRange('2026-12-08', '09:30');
    const durationMin =
      (new Date(range.data_hora_fim).getTime() - new Date(range.data_hora_inicio).getTime()) /
      60_000;
    expect(durationMin).toBe(30);
  });
});
