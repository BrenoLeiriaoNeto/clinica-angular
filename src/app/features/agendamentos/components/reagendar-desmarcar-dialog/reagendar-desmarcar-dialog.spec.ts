import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of, throwError } from 'rxjs';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { AgendamentosService } from '../../services/agendamentos.service';
import { buildSlotRange, parseLocalDateKey } from '../../utils/agenda-rules';
import { ReagendarDesmarcarDialog } from './reagendar-desmarcar-dialog';
import { By } from '@angular/platform-browser';
import { DatePicker } from '@openng/optimus-ui/datepicker';

describe('ReagendarDesmarcarDialog', () => {
  let fixture: ComponentFixture<ReagendarDesmarcarDialog>;
  let component: ReagendarDesmarcarDialog;
  let messageService: MessageService;

  const isSubmittingSignal = signal(false);

  const agendamentosServiceMock = {
    isSubmitting: isSubmittingSignal.asReadonly(),
    reagendar: vi.fn(),
    desmarcar: vi.fn(),
  };

  const mondayMorning = new Date(2026, 10, 30, 8, 0, 0); // Segunda 30/11/2026 08:00
  const currentSlot = buildSlotRange(new Date(2026, 10, 30), '11:00');
  const suggestedSlot = buildSlotRange(new Date(2026, 11, 1), '14:30'); // Terça 01/12/2026 14:30

  const mockMedicos: MedicoResumo[] = [
    {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
  ];

  const baseAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: currentSlot.start.toISOString(),
    data_hora_fim: currentSlot.end.toISOString(),
    status: 'REAGENDAMENTO_SOLICITADO',
    motivo_alteracao: 'Reunião no trabalho',
    horario_sugerido_paciente: suggestedSlot.start.toISOString(),
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: mondayMorning.toISOString(),
    atualizado_em: mondayMorning.toISOString(),
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'lucas@medicore.com',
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
    vi.useFakeTimers();
    vi.setSystemTime(mondayMorning);

    isSubmittingSignal.set(false);
    agendamentosServiceMock.reagendar.mockReset();
    agendamentosServiceMock.desmarcar.mockReset();

    await TestBed.configureTestingModule({
      imports: [ReagendarDesmarcarDialog],
      providers: [
        MessageService,
        { provide: AgendamentosService, useValue: agendamentosServiceMock },
      ],
    }).compileComponents();

    messageService = TestBed.inject(MessageService);
    vi.spyOn(messageService, 'add');

    fixture = TestBed.createComponent(ReagendarDesmarcarDialog);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('medicos', mockMedicos);
    fixture.componentRef.setInput('agendamentos', [baseAgendamento]);
    fixture.componentRef.setInput('agendamento', baseAgendamento);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('prepopulates suggested date and time (toLocalTimeKey) and submits reschedule successfully', () => {
    const rescheduled: Agendamento = {
      ...baseAgendamento,
      data_hora_inicio: suggestedSlot.start.toISOString(),
      data_hora_fim: suggestedSlot.end.toISOString(),
      status: 'AGENDADO',
      horario_sugerido_paciente: null,
    };
    agendamentosServiceMock.reagendar.mockReturnValueOnce(of(rescheduled));
    const updatedSpy = vi.fn();
    component.updated.subscribe(updatedSpy);

    fixture.componentRef.setInput('initialMode', 'REAGENDAR');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Solicitação enviada pelo paciente');
    expect(el.querySelector('#panel-reagendar')).toBeTruthy();

    const dateInput = el.querySelector('#reag-data') as HTMLInputElement;
    expect(dateInput.value).toBe('01/12/2026');
    expect(el.querySelector('#reag-hora option[value="14:30"]')).toBeTruthy();

    const form = el.querySelector('#panel-reagendar form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(agendamentosServiceMock.reagendar).toHaveBeenCalledWith('ag-1', {
      medico_id: 'med-1',
      data_hora_inicio: suggestedSlot.start.toISOString(),
      data_hora_fim: suggestedSlot.end.toISOString(),
      motivo_alteracao: 'Reunião no trabalho',
    });
    expect(updatedSpy).toHaveBeenCalledWith(rescheduled);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Consulta reagendada' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('validates weekend date on REAGENDAR and switches tabs with ARIA attributes', () => {
    fixture.componentRef.setInput('agendamento', {
      ...baseAgendamento,
      status: 'AGENDADO',
      horario_sugerido_paciente: null,
      motivo_alteracao: null,
    });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const pickerDe = fixture.debugElement.query(By.directive(DatePicker));
    expect(pickerDe).toBeTruthy();
    pickerDe.triggerEventHandler('onSelect', parseLocalDateKey('2026-12-05'));
    fixture.detectChanges();

    expect(el.querySelector('#reag-data-err')?.textContent).toContain(
      'Sem atendimento aos finais de semana',
    );

    const desmarcarTab = el.querySelector('#tab-desmarcar') as HTMLButtonElement;
    desmarcarTab.click();
    fixture.detectChanges();

    expect(desmarcarTab.getAttribute('aria-selected')).toBe('true');
    expect(el.querySelector('#panel-desmarcar')).toBeTruthy();
    expect(el.textContent).toContain('Cancelamento dentro do prazo');

    // Submete desmarcação sem motivo -> erro de validação
    const form = el.querySelector('#panel-desmarcar form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(agendamentosServiceMock.desmarcar).not.toHaveBeenCalled();
    expect(el.querySelector('#desc-motivo-err')?.textContent).toContain('Informe o motivo');
  });

  it('warns about Falta Cobrada (< 2h), submits desmarcar with warn toast, and handles errors', () => {
    const soonSlot = buildSlotRange(new Date(2026, 10, 30), '09:00'); // 1h depois das 08:00
    const lateAg: Agendamento = {
      ...baseAgendamento,
      status: 'AGENDADO',
      data_hora_inicio: soonSlot.start.toISOString(),
      data_hora_fim: soonSlot.end.toISOString(),
      horario_sugerido_paciente: null,
      motivo_alteracao: null,
    };

    const cancelledResult: Agendamento = {
      ...lateAg,
      status: 'FALTA_COBRADA',
      cobrar_taxa_cancelamento: true,
    };

    agendamentosServiceMock.desmarcar
      .mockReturnValueOnce(throwError(() => new Error('Erro ao desmarcar')))
      .mockReturnValueOnce(of(cancelledResult));

    const updatedSpy = vi.fn();
    component.updated.subscribe(updatedSpy);

    fixture.componentRef.setInput('agendamento', lateAg);
    fixture.componentRef.setInput('initialMode', 'DESMARCAR');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Falta Cobrada');

    const motivoInput = el.querySelector('#desc-motivo') as HTMLTextAreaElement;
    motivoInput.value = 'Paciente não compareceu';
    motivoInput.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const form = el.querySelector('#panel-desmarcar form') as HTMLFormElement;

    // 1ª tentativa falha e mostra alert
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Erro ao desmarcar');
    expect(component.visible()).toBe(true);

    // 2ª tentativa sucede com toast warn
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(agendamentosServiceMock.desmarcar).toHaveBeenLastCalledWith(
      lateAg,
      'Paciente não compareceu',
    );
    expect(updatedSpy).toHaveBeenCalledWith(cancelledResult);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({
        severity: 'warn',
        summary: 'Desmarcação registrada como Falta Cobrada',
      }),
    );
    expect(component.visible()).toBe(false);
  });
});
