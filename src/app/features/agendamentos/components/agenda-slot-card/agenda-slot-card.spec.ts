import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento, AgendaSlot } from '../../models/agendamento.model';
import { AgendaSlotCard } from './agenda-slot-card';

describe('AgendaSlotCard', () => {
  let fixture: ComponentFixture<AgendaSlotCard>;
  let component: AgendaSlotCard;

  const baseAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-11-30T13:00:00Z',
    data_hora_fim: '2026-11-30T13:30:00Z',
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: 'Retorno anual',
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: '2026-11-28T10:00:00Z',
    atualizado_em: '2026-11-28T10:00:00Z',
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'lucas@medicore.com',
      documento: '***.482.910-**',
      telefone: '(11) 99123-4567',
      data_nascimento: '1994-05-18',
    },
  };

  const freeSlot: AgendaSlot = {
    key: '2026-11-30_10:00',
    turno: 'MANHA',
    horaInicio: '10:00',
    horaFim: '10:30',
    inicioIso: '2026-11-30T13:00:00Z',
    fimIso: '2026-11-30T13:30:00Z',
    state: 'DISPONIVEL',
    agendamento: null,
    historicoCancelados: [],
    motivoIndisponibilidade: null,
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AgendaSlotCard],
    }).compileComponents();

    fixture = TestBed.createComponent(AgendaSlotCard);
    component = fixture.componentInstance;
  });

  it('renders available slot and emits schedule when canManage is true', () => {
    const scheduleSpy = vi.fn();
    component.schedule.subscribe(scheduleSpy);

    fixture.componentRef.setInput('slot', freeSlot);
    fixture.componentRef.setInput('canManage', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('10:00');
    expect(el.textContent).toContain('Horário disponível');

    const scheduleBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Agendar'),
    );
    expect(scheduleBtn).toBeTruthy();
    scheduleBtn!.click();

    expect(scheduleSpy).toHaveBeenCalledWith('10:00');
  });

  it('renders blocked slot message and hides actions when canManage is false', () => {
    fixture.componentRef.setInput('slot', {
      ...freeSlot,
      state: 'INDISPONIVEL_ANTECEDENCIA',
      motivoIndisponibilidade: 'Exige antecedência mínima de 2 horas.',
    } satisfies AgendaSlot);
    fixture.componentRef.setInput('canManage', false);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Exige antecedência mínima de 2 horas.');
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('renders occupied slot with triage pill and emits triage, reschedule, and cancelAppointment', () => {
    const triageSpy = vi.fn();
    const rescheduleSpy = vi.fn();
    const cancelSpy = vi.fn();
    component.triage.subscribe(triageSpy);
    component.reschedule.subscribe(rescheduleSpy);
    component.cancelAppointment.subscribe(cancelSpy);

    const occupiedAg: Agendamento = {
      ...baseAgendamento,
      status: 'CONFIRMADO',
      classificacao_triagem: 'EMERGENCIA',
      notas_triagem: 'Dor torácica intensa',
    };

    fixture.componentRef.setInput('slot', {
      ...freeSlot,
      state: 'OCUPADO',
      agendamento: occupiedAg,
    } satisfies AgendaSlot);
    fixture.componentRef.setInput('canManage', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Confirmado');
    expect(el.textContent).toContain('Emergência (Vermelho)');
    expect(el.textContent).toContain('Dor torácica intensa');

    (el.querySelector('button[aria-label="Atualizar triagem de Lucas Mendes"]') as HTMLButtonElement).click();
    (el.querySelector('button[aria-label="Reagendar consulta de Lucas Mendes"]') as HTMLButtonElement).click();
    (el.querySelector('button[aria-label="Desmarcar consulta de Lucas Mendes"]') as HTMLButtonElement).click();

    expect(triageSpy).toHaveBeenCalledWith(occupiedAg);
    expect(rescheduleSpy).toHaveBeenCalledWith(occupiedAg);
    expect(cancelSpy).toHaveBeenCalledWith(occupiedAg);
  });

  it('hides edit and triage buttons for CONCLUIDO appointments', () => {
    fixture.componentRef.setInput('slot', {
      ...freeSlot,
      state: 'OCUPADO',
      agendamento: { ...baseAgendamento, status: 'CONCLUIDO' },
    } satisfies AgendaSlot);
    fixture.componentRef.setInput('canManage', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Concluído');
    expect(el.textContent).toContain('Retorno anual');
    expect(el.querySelectorAll('button').length).toBe(0);
  });

  it('exibe pill de atraso e botão Registrar Falta quando AGENDADO ultrapassa 15 min de tolerância', () => {
    vi.useFakeTimers();
    const now = new Date(2026, 10, 30, 10, 40, 0);
    vi.setSystemTime(now);
    TestBed.inject(ClockService).sync();

    try {
      const cancelSpy = vi.fn();
      component.cancelAppointment.subscribe(cancelSpy);

      const overdueAg: Agendamento = {
        ...baseAgendamento,
        status: 'AGENDADO',
        data_hora_inicio: new Date(2026, 10, 30, 10, 0, 0).toISOString(),
        data_hora_fim: new Date(2026, 10, 30, 10, 30, 0).toISOString(),
      };

      fixture.componentRef.setInput('slot', {
        ...freeSlot,
        state: 'OCUPADO',
        agendamento: overdueAg,
      } satisfies AgendaSlot);
      fixture.componentRef.setInput('canManage', true);
      fixture.detectChanges();

      const el = fixture.nativeElement as HTMLElement;
      expect(el.querySelector('.overdue-pill')?.textContent).toContain('Atrasado há 40 min');

      const faltaBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
        b.textContent?.includes('Registrar Falta'),
      );
      expect(faltaBtn).toBeTruthy();
      faltaBtn!.click();
      expect(cancelSpy).toHaveBeenCalledWith(overdueAg);
    } finally {
      vi.useRealTimers();
    }
  });

  it('exibe trilha de auditoria no slot livre para último cancelamento e falta cobrada', () => {
    const cancelado: Agendamento = {
      ...baseAgendamento,
      status: 'CANCELADO',
      atualizado_em: '2026-11-30T11:15:00Z',
      atualizado_por: {
        id: 'rec-1',
        nome_completo: 'Camila Andrade',
        role: 'RECEPCIONISTA',
      },
    };

    fixture.componentRef.setInput('slot', {
      ...freeSlot,
      historicoCancelados: [cancelado],
    } satisfies AgendaSlot);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.querySelector('.audit-caption')?.textContent).toContain('Cancelamento');
    expect(el.querySelector('.audit-caption')?.textContent).toContain('Lucas Mendes');
    expect(el.querySelector('.audit-caption')?.textContent).toContain('por Camila Andrade em');

    fixture.componentRef.setInput('slot', {
      ...freeSlot,
      historicoCancelados: [{ ...cancelado, status: 'FALTA_COBRADA' }],
    } satisfies AgendaSlot);
    fixture.detectChanges();

    expect(el.querySelector('.audit-caption')?.textContent).toContain('Falta cobrada');
  });
});
