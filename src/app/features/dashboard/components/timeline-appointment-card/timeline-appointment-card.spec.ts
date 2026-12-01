import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { TimelineAppointmentCard } from './timeline-appointment-card';

describe('TimelineAppointmentCard', () => {
  let fixture: ComponentFixture<TimelineAppointmentCard>;

  const baseAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-11-30T14:00:00Z',
    data_hora_fim: '2026-11-30T14:30:00Z',
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: 'Retorno cardiológico',
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: '2026-11-30T10:00:00Z',
    atualizado_em: '2026-11-30T10:00:00Z',
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'paciente@medicore.com',
      documento: '***.482.910-**',
      telefone: '(11) 99123-4567',
      data_nascimento: '1994-05-18',
    },
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [TimelineAppointmentCard],
    }).compileComponents();

    fixture = TestBed.createComponent(TimelineAppointmentCard);
  });

  it('exibe botão de Check-in no modo RECEPTION e emite o agendamento ao clicar', () => {
    const checkinSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', baseAgendamento);
    fixture.componentRef.setInput('mode', 'RECEPTION');
    fixture.componentInstance.checkin.subscribe(checkinSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');

    const checkinBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Check-in'),
    );
    expect(checkinBtn).toBeTruthy();
    checkinBtn!.click();

    expect(checkinSpy).toHaveBeenCalledWith(baseAgendamento);
  });

  it('exibe pill de triagem e botão Atender no modo DOCTOR para paciente confirmado', () => {
    const confirmed: Agendamento = {
      ...baseAgendamento,
      status: 'CONFIRMADO',
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'Febre 38.2°C',
    };

    const consultSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', confirmed);
    fixture.componentRef.setInput('mode', 'DOCTOR');
    fixture.componentRef.setInput('showMedico', false);
    fixture.componentInstance.openConsultation.subscribe(consultSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Urgente (Amarelo)');
    expect(el.textContent).toContain('Febre 38.2°C');
    expect(el.textContent).not.toContain('Dr. Henrique Vasconcelos');

    const atenderBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Atender'),
    );
    expect(atenderBtn).toBeTruthy();
    atenderBtn!.click();

    expect(consultSpy).toHaveBeenCalledWith(confirmed);
  });

  it('exibe pill de atraso e botão Registrar Falta quando AGENDADO ultrapassa 15 min', () => {
    const pastStart = new Date(Date.now() - 40 * 60_000).toISOString();
    const pastEnd = new Date(Date.now() - 10 * 60_000).toISOString();
    const overdueAg: Agendamento = {
      ...baseAgendamento,
      status: 'AGENDADO',
      data_hora_inicio: pastStart,
      data_hora_fim: pastEnd,
    };

    const cancelSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', overdueAg);
    fixture.componentRef.setInput('mode', 'RECEPTION');
    fixture.componentInstance.cancelAppointment.subscribe(cancelSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Atrasado há');

    const faltaBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Registrar Falta'),
    );
    expect(faltaBtn).toBeTruthy();
    faltaBtn!.click();
    expect(cancelSpy).toHaveBeenCalledWith(overdueAg);
  });

  it('não marca como atrasado quando o paciente já fez check-in (CONFIRMADO)', () => {
    const pastStart = new Date(Date.now() - 40 * 60_000).toISOString();
    const pastEnd = new Date(Date.now() - 10 * 60_000).toISOString();
    fixture.componentRef.setInput('agendamento', {
      ...baseAgendamento,
      status: 'CONFIRMADO',
      data_hora_inicio: pastStart,
      data_hora_fim: pastEnd,
    });
    fixture.componentRef.setInput('mode', 'RECEPTION');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Atrasado há');
  });
});
