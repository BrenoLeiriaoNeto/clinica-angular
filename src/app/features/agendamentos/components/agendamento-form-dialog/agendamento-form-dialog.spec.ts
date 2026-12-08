import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of, throwError } from 'rxjs';
import { Paciente } from '../../../pacientes/models/paciente.model';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { AgendamentosService } from '../../services/agendamentos.service';
import { buildSlotRange, parseLocalDateKey } from '../../utils/agenda-rules';
import { AgendamentoFormDialog } from './agendamento-form-dialog';
import { By } from '@angular/platform-browser';
import { DatePicker } from '@openng/optimus-ui/datepicker';

describe('AgendamentoFormDialog', () => {
  let fixture: ComponentFixture<AgendamentoFormDialog>;
  let component: AgendamentoFormDialog;
  let messageService: MessageService;

  const isSubmittingSignal = signal(false);

  const agendamentosServiceMock = {
    isSubmitting: isSubmittingSignal.asReadonly(),
    agendar: vi.fn(),
  };

  const mondayMorning = new Date(2026, 10, 30, 8, 0, 0); // Segunda 30/11/2026 08:00
  const occupiedSlot = buildSlotRange(new Date(2026, 10, 30), '10:30');

  const mockMedicos: MedicoResumo[] = [
    {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
  ];

  const mockPacientes: Paciente[] = [
    {
      id: 'pac-1',
      email: 'lucas@medicore.com',
      nome_completo: 'Lucas Mendes',
      role: 'PACIENTE',
      documento: '***.482.910-**',
      data_nascimento: '1994-05-18',
      telefone: '(11) 99123-4567',
      ativo: true,
      criado_em: '2026-11-20T10:00:00Z',
      atualizado_em: '2026-11-20T10:00:00Z',
    },
    {
      id: 'pac-inativo',
      email: 'inativo@medicore.com',
      nome_completo: 'Paciente Inativo',
      role: 'PACIENTE',
      documento: null,
      data_nascimento: null,
      telefone: null,
      ativo: false,
      criado_em: '2026-10-01T10:00:00Z',
      atualizado_em: '2026-10-01T10:00:00Z',
    },
  ];

  const existingAgendamento: Agendamento = {
    id: 'ag-existing',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: occupiedSlot.start.toISOString(),
    data_hora_fim: occupiedSlot.end.toISOString(),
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

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(mondayMorning);

    isSubmittingSignal.set(false);
    agendamentosServiceMock.agendar.mockReset();

    await TestBed.configureTestingModule({
      imports: [AgendamentoFormDialog],
      providers: [
        MessageService,
        { provide: AgendamentosService, useValue: agendamentosServiceMock },
      ],
    }).compileComponents();

    messageService = TestBed.inject(MessageService);
    vi.spyOn(messageService, 'add');

    fixture = TestBed.createComponent(AgendamentoFormDialog);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('medicos', mockMedicos);
    fixture.componentRef.setInput('pacientes', mockPacientes);
    fixture.componentRef.setInput('agendamentos', [existingAgendamento]);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  function setSelect(selector: string, value: string): void {
    const select = fixture.nativeElement.querySelector(selector) as HTMLSelectElement;
    select.value = value;
    select.dispatchEvent(new Event('input', { bubbles: true }));
    select.dispatchEvent(new Event('change', { bubbles: true }));
    select.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
  }

  const setDate = (dateKey: string) => {
    const pickerDe = fixture.debugElement.query(By.directive(DatePicker));
    expect(pickerDe).toBeTruthy();
    pickerDe.triggerEventHandler('onSelect', parseLocalDateKey(dateKey));
    fixture.detectChanges();
  };

  it('lists only active pacientes and validates weekend, conflict, and required fields', () => {
    fixture.componentRef.setInput('preselectedMedicoId', 'med-1');
    fixture.componentRef.setInput('preselectedDateKey', '2026-11-30');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const pacOptions = Array.from(el.querySelectorAll('#ag-paciente option')).map((o) =>
      o.textContent?.trim(),
    );
    expect(pacOptions.some((t) => t?.includes('Lucas Mendes'))).toBe(true);
    expect(pacOptions.some((t) => t?.includes('Paciente Inativo'))).toBe(false);

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(agendamentosServiceMock.agendar).not.toHaveBeenCalled();
    expect(el.querySelector('#ag-paciente-err')?.textContent).toContain('Selecione o paciente.');
    expect(el.querySelector('#ag-hora-err')?.textContent).toContain('Selecione um horário');

    // Testa fim de semana (Sábado 2026-12-05)
    setDate('2026-12-05');
    expect(el.querySelector('#ag-data-err')?.textContent).toContain('sábados e domingos');

    // Testa horário ocupado (10:30 já ocupado)
    setDate('2026-11-30');
    const slot1030Option = el.querySelector('#ag-hora option[value="10:30"]') as HTMLOptionElement;
    expect(slot1030Option.disabled).toBe(true);
    expect(slot1030Option.textContent).toContain('(Ocupado)');
  });

  it('submits valid appointment, emits created, shows toast, and closes dialog', () => {
    const slot1100 = buildSlotRange(new Date(2026, 10, 30), '11:00');
    const createdAg: Agendamento = {
      ...existingAgendamento,
      id: 'ag-new',
      data_hora_inicio: slot1100.start.toISOString(),
      data_hora_fim: slot1100.end.toISOString(),
      observacoes: 'Primeira consulta',
      paciente: {
        id: 'pac-1',
        nome_completo: 'Lucas Mendes',
        email: 'lucas@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
    };
    agendamentosServiceMock.agendar.mockReturnValueOnce(of(createdAg));

    const createdSpy = vi.fn();
    component.created.subscribe(createdSpy);

    fixture.componentRef.setInput('preselectedMedicoId', 'med-1');
    fixture.componentRef.setInput('preselectedDateKey', '2026-11-30');
    fixture.componentRef.setInput('preselectedTime', '11:00');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    setSelect('#ag-paciente', 'pac-1');
    const obs = fixture.nativeElement.querySelector('#ag-obs') as HTMLTextAreaElement;
    obs.value = 'Primeira consulta';
    obs.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(agendamentosServiceMock.agendar).toHaveBeenCalledWith({
      paciente_id: 'pac-1',
      medico_id: 'med-1',
      data_hora_inicio: slot1100.start.toISOString(),
      data_hora_fim: slot1100.end.toISOString(),
      observacoes: 'Primeira consulta',
    });
    expect(createdSpy).toHaveBeenCalledWith(createdAg);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Consulta agendada' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('displays API errors and closes when Cancelar is clicked', () => {
    agendamentosServiceMock.agendar
      .mockReturnValueOnce(throwError(() => new Error('Conflito no banco')))
      .mockReturnValueOnce(throwError(() => 'unexpected'));

    fixture.componentRef.setInput('preselectedMedicoId', 'med-1');
    fixture.componentRef.setInput('preselectedDateKey', '2026-11-30');
    fixture.componentRef.setInput('preselectedTime', '11:00');
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    setSelect('#ag-paciente', 'pac-1');

    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector('form') as HTMLFormElement;

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Conflito no banco');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível concluir o agendamento',
    );

    const cancelBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    cancelBtn?.click();
    fixture.detectChanges();
    expect(component.visible()).toBe(false);
  });
});
