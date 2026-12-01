import { Agendamento, MedicoResumo } from '../../agendamentos/models/agendamento.model';
import {
  buildDoctorOccupancySummaries,
  getClinicShiftStatus,
  getFirstName,
  getGreetingByHour,
  isHighPriorityTriage,
  sortAppointmentsForTimeline,
} from './dashboard-utils';

describe('dashboard-utils', () => {
  const baseDay = new Date(2026, 10, 30, 14, 0, 0); // Segunda 30/11/2026 14:00

  const makeAgendamento = (overrides: Partial<Agendamento>): Agendamento => ({
    id: 'ag-default',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: new Date(2026, 10, 30, 14, 0, 0).toISOString(),
    data_hora_fim: new Date(2026, 10, 30, 14, 30, 0).toISOString(),
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: baseDay.toISOString(),
    atualizado_em: baseDay.toISOString(),
    ...overrides,
  });

  it('resolve saudação por horário e formata o primeiro nome preservando Dr./Dra.', () => {
    expect(getGreetingByHour(new Date(2026, 10, 30, 9, 0))).toBe('Bom dia');
    expect(getGreetingByHour(new Date(2026, 10, 30, 15, 0))).toBe('Boa tarde');
    expect(getGreetingByHour(new Date(2026, 10, 30, 20, 0))).toBe('Boa noite');

    expect(getFirstName('Camila Andrade')).toBe('Camila');
    expect(getFirstName('Dr. Henrique Vasconcelos')).toBe('Dr. Henrique');
    expect(getFirstName('Dra. Beatriz Alencar')).toBe('Dra. Beatriz');
    expect(getFirstName('Dr.')).toBe('Dr.');
    expect(getFirstName('Dra.   ')).toBe('Dra.');
    expect(getFirstName('   ')).toBe('Equipe');
    expect(getFirstName(undefined)).toBe('Equipe');
    expect(getFirstName(null)).toBe('Equipe');
  });

  it('classifica turno da manhã, almoço, tarde, pré-abertura e fim de semana', () => {
    expect(getClinicShiftStatus(new Date(2026, 10, 30, 7, 30)).tone).toBe('break');
    expect(getClinicShiftStatus(new Date(2026, 10, 30, 9, 30)).tone).toBe('active');
    expect(getClinicShiftStatus(new Date(2026, 10, 30, 12, 30)).tone).toBe('break');
    expect(getClinicShiftStatus(new Date(2026, 10, 30, 15, 0)).tone).toBe('active');
    expect(getClinicShiftStatus(new Date(2026, 10, 30, 20, 0)).tone).toBe('closed');
    expect(getClinicShiftStatus(new Date(2026, 10, 29, 10, 0)).tone).toBe('closed');
  });

  it('ordena linha do tempo por status clínico e prioridade de Manchester', () => {
    const agendado = makeAgendamento({ id: 'ag-agendado', status: 'AGENDADO' });
    const verde = makeAgendamento({
      id: 'ag-verde',
      status: 'CONFIRMADO',
      classificacao_triagem: 'POUCO_URGENTE',
      data_hora_inicio: new Date(2026, 10, 30, 14, 0, 0).toISOString(),
    });
    const emergencia = makeAgendamento({
      id: 'ag-emergencia',
      status: 'CONFIRMADO',
      classificacao_triagem: 'EMERGENCIA',
      data_hora_inicio: new Date(2026, 10, 30, 15, 0, 0).toISOString(),
    });
    const emAtendimento = makeAgendamento({ id: 'ag-atual', status: 'EM_ATENDIMENTO' });

    expect(isHighPriorityTriage(emergencia)).toBe(true);
    expect(isHighPriorityTriage(verde)).toBe(false);

    const ordered = sortAppointmentsForTimeline([agendado, verde, emergencia, emAtendimento]);
    expect(ordered.map((a) => a.id)).toEqual([
      'ag-atual',
      'ag-emergencia',
      'ag-verde',
      'ag-agendado',
    ]);
  });

  it('calcula ocupação diária, paciente em atendimento e próximo da fila por médico', () => {
    const medico: MedicoResumo = {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    };

    const items: Agendamento[] = [
      makeAgendamento({ id: 'ag-1', status: 'EM_ATENDIMENTO' }),
      makeAgendamento({
        id: 'ag-2',
        status: 'CONFIRMADO',
        classificacao_triagem: 'URGENTE',
        data_hora_inicio: new Date(2026, 10, 30, 14, 30, 0).toISOString(),
      }),
      makeAgendamento({ id: 'ag-cancelado', status: 'CANCELADO' }),
    ];

    const [summary] = buildDoctorOccupancySummaries([medico], items, baseDay);

    expect(summary?.ocupados).toBe(2);
    expect(summary?.totalSlots).toBe(19);
    expect(summary?.ocupacaoPercent).toBe(11);
    expect(summary?.emAtendimento?.id).toBe('ag-1');
    expect(summary?.aguardandoCount).toBe(1);
    expect(summary?.proximoAgendamento?.id).toBe('ag-2');
  });

  it('valida isHighPriorityTriage para todos os níveis relevantes e fallback de próximo agendamento', () => {
    expect(
      isHighPriorityTriage(makeAgendamento({ classificacao_triagem: 'MUITO_URGENTE' })),
    ).toBe(true);
    expect(isHighPriorityTriage(makeAgendamento({ classificacao_triagem: 'URGENTE' }))).toBe(false);
    expect(isHighPriorityTriage(makeAgendamento({ classificacao_triagem: null }))).toBe(false);

    const med1: MedicoResumo = {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    };
    const med2: MedicoResumo = {
      id: 'med-2',
      nome_completo: 'Dra. Beatriz Alencar',
      especialidade: null,
      documento: 'CRM-SP 192.410',
      ativo: true,
    };

    const items: Agendamento[] = [
      makeAgendamento({
        id: 'ag-reag',
        medico_id: 'med-1',
        status: 'REAGENDAMENTO_SOLICITADO',
        data_hora_inicio: new Date(2026, 10, 30, 15, 0, 0).toISOString(),
      }),
      makeAgendamento({
        id: 'ag-outro-dia',
        medico_id: 'med-2',
        status: 'CONFIRMADO',
        data_hora_inicio: new Date(2026, 11, 1, 10, 0, 0).toISOString(),
      }),
    ];

    const [sum1, sum2] = buildDoctorOccupancySummaries([med1, med2], items, baseDay);

    expect(sum1?.ocupados).toBe(1);
    expect(sum1?.aguardandoCount).toBe(0);
    expect(sum1?.proximoAgendamento?.id).toBe('ag-reag');

    expect(sum2?.ocupados).toBe(0);
    expect(sum2?.ocupacaoPercent).toBe(0);
    expect(sum2?.emAtendimento).toBeNull();
    expect(sum2?.proximoAgendamento).toBeNull();
  });
});
