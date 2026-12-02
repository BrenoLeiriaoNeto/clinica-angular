import { Agendamento } from '../models/agendamento.model';
import {
  CLINIC_SLOT_TEMPLATES,
  formatOverdueLabel,
  generateDaySlots,
  getNextBusinessDay,
  getOverdueMinutes,
  isAppointmentOverdue,
  parseLocalDateKey,
  toLocalDateKey,
  toLocalTimeKey,
  validateAppointmentSlot,
  willChargeCancellationFee,
} from './agenda-rules';

describe('agenda-rules', () => {
  const mondayMorning = new Date(2026, 10, 30, 8, 0, 0); // Segunda 30/11/2026 08:00

  it('gera exatamente 8 slots de manhã (08:00–12:00) e 11 de tarde (13:30–19:00)', () => {
    const manha = CLINIC_SLOT_TEMPLATES.filter((s) => s.turno === 'MANHA');
    const tarde = CLINIC_SLOT_TEMPLATES.filter((s) => s.turno === 'TARDE');

    expect(manha.length).toBe(8);
    expect(manha[0]?.horaInicio).toBe('08:00');
    expect(manha[manha.length - 1]?.horaFim).toBe('12:00');

    expect(tarde.length).toBe(11);
    expect(tarde[0]?.horaInicio).toBe('13:30');
    expect(tarde[tarde.length - 1]?.horaFim).toBe('19:00');
  });

  it('rejeita fim de semana, horário de almoço e antecedência inferior a 2 horas', () => {
    const saturday = new Date(2026, 10, 28, 10, 0, 0);
    expect(validateAppointmentSlot(saturday, new Date(2026, 10, 27, 8, 0, 0)).valid).toBe(false);

    const lunchSlot = new Date(2026, 10, 30, 12, 30, 0);
    expect(validateAppointmentSlot(lunchSlot, mondayMorning).valid).toBe(false);

    const tooSoon = new Date(2026, 10, 30, 9, 30, 0); // 1h30 depois das 08:00
    expect(validateAppointmentSlot(tooSoon, mondayMorning).valid).toBe(false);

    const validSlot = new Date(2026, 10, 30, 10, 0, 0); // exatamente 2h depois das 08:00
    expect(validateAppointmentSlot(validSlot, mondayMorning).valid).toBe(true);
  });

  it('sinaliza cobrança de taxa quando desmarcação ocorre com menos de 2h de antecedência', () => {
    const consultaAs10 = new Date(2026, 10, 30, 10, 0, 0).toISOString();

    expect(willChargeCancellationFee(consultaAs10, new Date(2026, 10, 30, 8, 30, 0))).toBe(true);
    expect(willChargeCancellationFee(consultaAs10, new Date(2026, 10, 30, 8, 0, 0))).toBe(false);
  });

  it('avança sábado e domingo para segunda-feira em getNextBusinessDay', () => {
    const saturday = new Date(2026, 10, 28, 15, 0, 0);
    const next = getNextBusinessDay(saturday);

    expect(next.getDay()).toBe(1);
    expect(next.getDate()).toBe(30);
  });

  it('marca slots ocupados, libera horários cancelados e respeita antecedência de 2h', () => {
    const agendamentoAtivo: Agendamento = {
      id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: 'med-1',
      data_hora_inicio: new Date(2026, 10, 30, 10, 30, 0).toISOString(),
      data_hora_fim: new Date(2026, 10, 30, 11, 0, 0).toISOString(),
      status: 'AGENDADO',
      motivo_alteracao: null,
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: null,
      classificacao_triagem: null,
      notas_triagem: null,
      criado_em: mondayMorning.toISOString(),
      atualizado_em: mondayMorning.toISOString(),
    };

    const agendamentoCancelado: Agendamento = {
      ...agendamentoAtivo,
      id: 'ag-2',
      data_hora_inicio: new Date(2026, 10, 30, 11, 0, 0).toISOString(),
      data_hora_fim: new Date(2026, 10, 30, 11, 30, 0).toISOString(),
      status: 'CANCELADO',
    };

    const slots = generateDaySlots(
      new Date(2026, 10, 30),
      [agendamentoAtivo, agendamentoCancelado],
      'med-1',
      mondayMorning,
    );

    const slot0930 = slots.find((s) => s.horaInicio === '09:30');
    const slot1000 = slots.find((s) => s.horaInicio === '10:00');
    const slot1030 = slots.find((s) => s.horaInicio === '10:30');
    const slot1100 = slots.find((s) => s.horaInicio === '11:00');

    expect(slot0930?.state).toBe('INDISPONIVEL_ANTECEDENCIA');
    expect(slot1000?.state).toBe('DISPONIVEL');
    expect(slot1030?.state).toBe('OCUPADO');
    expect(slot1100?.state).toBe('DISPONIVEL');
    expect(slot1100?.historicoCancelados.length).toBe(1);
  });

  it('rejeita data inválida (NaN), formata chaves locais e marca todos os slots como FIM_DE_SEMANA aos sábados', () => {
    expect(validateAppointmentSlot(new Date('invalid'), mondayMorning).valid).toBe(false);

    const parsed = parseLocalDateKey('2026-12-01');
    expect(toLocalDateKey(parsed)).toBe('2026-12-01');
    expect(toLocalTimeKey(new Date(2026, 11, 1, 9, 5))).toBe('09:05');

    const sunday = new Date(2026, 10, 29, 10, 0, 0);
    expect(getNextBusinessDay(sunday).getDate()).toBe(30);

    const saturdaySlots = generateDaySlots(
      new Date(2026, 10, 28),
      [],
      'med-1',
      new Date(2026, 10, 27, 8, 0, 0),
    );
    expect(saturdaySlots.length).toBe(19);
    expect(saturdaySlots.every((s) => s.state === 'FIM_DE_SEMANA')).toBe(true);
  });

  it('identifica atraso apenas para AGENDADO acima de 15 minutos e formata o tempo decorrido', () => {
    const start0900 = new Date(2026, 10, 30, 9, 0, 0).toISOString();

    expect(
      isAppointmentOverdue(
        { status: 'AGENDADO', data_hora_inicio: start0900 },
        new Date(2026, 10, 30, 9, 14, 0),
      ),
    ).toBe(false);

    const overdue25 = getOverdueMinutes(
      { status: 'AGENDADO', data_hora_inicio: start0900 },
      new Date(2026, 10, 30, 9, 25, 0),
    );
    expect(overdue25).toBe(25);
    expect(formatOverdueLabel(overdue25!)).toBe('Atrasado há 25 min');

    expect(
      isAppointmentOverdue(
        { status: 'CONFIRMADO', data_hora_inicio: start0900 },
        new Date(2026, 10, 30, 10, 30, 0),
      ),
    ).toBe(false);

    expect(
      getOverdueMinutes(
        { status: 'AGENDADO', data_hora_inicio: 'data-invalida' },
        new Date(2026, 10, 30, 10, 30, 0),
      ),
    ).toBeNull();

    expect(formatOverdueLabel(90)).toBe('Atrasado há 1h 30min');
    expect(formatOverdueLabel(120)).toBe('Atrasado há 2h');
    expect(formatOverdueLabel(1500)).toBe('Atrasado há 1 dia');
    expect(formatOverdueLabel(3000)).toBe('Atrasado há 2 dias');
  });
});
