import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of, throwError } from 'rxjs';
import { Agendamento } from '../../models/agendamento.model';
import { AgendamentosService } from '../../services/agendamentos.service';
import { TriagemCheckinDialog } from './triagem-checkin-dialog';

describe('TriagemCheckinDialog', () => {
  let fixture: ComponentFixture<TriagemCheckinDialog>;
  let component: TriagemCheckinDialog;
  let messageService: MessageService;

  const isSubmittingSignal = signal(false);

  const agendamentosServiceMock = {
    isSubmitting: isSubmittingSignal.asReadonly(),
    confirmarChegada: vi.fn(),
    registrarTriagem: vi.fn(),
  };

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
    observacoes: null,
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
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
  };

  beforeEach(async () => {
    isSubmittingSignal.set(false);
    agendamentosServiceMock.confirmarChegada.mockReset();
    agendamentosServiceMock.registrarTriagem.mockReset();

    await TestBed.configureTestingModule({
      imports: [TriagemCheckinDialog],
      providers: [
        MessageService,
        { provide: AgendamentosService, useValue: agendamentosServiceMock },
      ],
    }).compileComponents();

    messageService = TestBed.inject(MessageService);
    vi.spyOn(messageService, 'add');

    fixture = TestBed.createComponent(TriagemCheckinDialog);
    component = fixture.componentInstance;
  });

  it('calls confirmarChegada for AGENDADO appointments using native radio selection', () => {
    const confirmed: Agendamento = {
      ...baseAgendamento,
      status: 'CONFIRMADO',
      classificacao_triagem: 'MUITO_URGENTE',
      notas_triagem: 'Febre 39°C',
    };
    agendamentosServiceMock.confirmarChegada.mockReturnValueOnce(of(confirmed));
    const updatedSpy = vi.fn();
    component.updated.subscribe(updatedSpy);

    fixture.componentRef.setInput('agendamento', baseAgendamento);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Check-in e Triagem Rápida (Manchester)');

    const radio = el.querySelector('input[type="radio"][value="MUITO_URGENTE"]') as HTMLInputElement;
    radio.checked = true;
    radio.dispatchEvent(new Event('change', { bubbles: true }));

    const notas = el.querySelector('#triagem-notas') as HTMLTextAreaElement;
    notas.value = 'Febre 39°C';
    notas.dispatchEvent(new Event('input', { bubbles: true }));
    fixture.detectChanges();

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(agendamentosServiceMock.confirmarChegada).toHaveBeenCalledWith('ag-1', {
      classificacao_triagem: 'MUITO_URGENTE',
      notas_triagem: 'Febre 39°C',
    });
    expect(updatedSpy).toHaveBeenCalledWith(confirmed);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Check-in confirmado' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('calls registrarTriagem for already CONFIRMADO appointments and preselects existing level', () => {
    const existing: Agendamento = {
      ...baseAgendamento,
      status: 'CONFIRMADO',
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'PA elevada',
    };
    agendamentosServiceMock.registrarTriagem.mockReturnValueOnce(of(existing));

    fixture.componentRef.setInput('agendamento', existing);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Atualizar Triagem Rápida');

    const selectedRadio = el.querySelector(
      'input[type="radio"][value="URGENTE"]',
    ) as HTMLInputElement;
    expect(selectedRadio.checked).toBe(true);

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(agendamentosServiceMock.registrarTriagem).toHaveBeenCalledWith('ag-1', {
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'PA elevada',
    });
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Triagem atualizada' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('shows error alert on failure and closes on Cancelar', () => {
    agendamentosServiceMock.confirmarChegada
      .mockReturnValueOnce(throwError(() => new Error('Falha na triagem')))
      .mockReturnValueOnce(throwError(() => 'unexpected'));

    fixture.componentRef.setInput('agendamento', baseAgendamento);
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector('form') as HTMLFormElement;

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('Falha na triagem');

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível salvar os dados da triagem',
    );

    const cancelBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    cancelBtn?.click();
    fixture.detectChanges();
    expect(component.visible()).toBe(false);
  });
});
