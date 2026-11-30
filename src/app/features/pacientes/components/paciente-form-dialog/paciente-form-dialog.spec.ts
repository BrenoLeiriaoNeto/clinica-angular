import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { of, throwError } from 'rxjs';
import { Paciente } from '../../models/paciente.model';
import { PacientesService } from '../../services/pacientes.service';
import { PacienteFormDialog } from './paciente-form-dialog';

describe('PacienteFormDialog', () => {
  let fixture: ComponentFixture<PacienteFormDialog>;
  let component: PacienteFormDialog;
  let messageService: MessageService;

  const isSubmittingSignal = signal(false);

  const pacientesServiceMock = {
    isSubmitting: isSubmittingSignal.asReadonly(),
    criar: vi.fn(),
    atualizar: vi.fn(),
  };

  const mockPaciente: Paciente = {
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
  };

  beforeEach(async () => {
    isSubmittingSignal.set(false);
    pacientesServiceMock.criar.mockReset();
    pacientesServiceMock.atualizar.mockReset();

    await TestBed.configureTestingModule({
      imports: [PacienteFormDialog],
      providers: [
        MessageService,
        { provide: PacientesService, useValue: pacientesServiceMock },
      ],
    }).compileComponents();

    messageService = TestBed.inject(MessageService);
    vi.spyOn(messageService, 'add');

    fixture = TestBed.createComponent(PacienteFormDialog);
    component = fixture.componentInstance;
  });

  function setInput(selector: string, value: string): HTMLInputElement {
    const input = fixture.nativeElement.querySelector(selector) as HTMLInputElement;
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('blur'));
    fixture.detectChanges();
    return input;
  }

  it('validates all Signal Form rules on create mode and formats CPF/phone on blur', () => {
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Novo Paciente');

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(pacientesServiceMock.criar).not.toHaveBeenCalled();
    expect(el.querySelector('#pac-nome-err')?.textContent).toContain('Informe o nome completo');
    expect(el.querySelector('#pac-email-err')?.textContent).toContain('Informe o e-mail');
    expect(el.querySelector('#pac-cpf-err')?.textContent).toContain('Informe o CPF');
    expect(el.querySelector('#pac-nasc-err')?.textContent).toContain('Informe a data de nascimento');
    expect(el.querySelector('#pac-tel-err')?.textContent).toContain('Informe o telefone');

    setInput('#pac-email', 'invalido');
    setInput('#pac-cpf', '111.111.111-11');
    setInput('#pac-nasc', '2099-01-01');
    setInput('#pac-tel', '11999');
    setInput('#pac-senha', '123');

    expect(el.querySelector('#pac-email-err')?.textContent).toContain('e-mail válido');
    expect(el.querySelector('#pac-cpf-err')?.textContent).toContain('CPF válido');
    expect(el.querySelector('#pac-nasc-err')?.textContent).toContain('data de nascimento válida');
    expect(el.querySelector('#pac-tel-err')?.textContent).toContain('telefone com DDD');
    expect(el.querySelector('#pac-senha-err')?.textContent).toContain('mínimo 6 caracteres');

    const cpfInput = setInput('#pac-cpf', '52998224725');
    const telInput = setInput('#pac-tel', '11987654321');
    expect(cpfInput.value).toBe('529.982.247-25');
    expect(telInput.value).toBe('(11) 98765-4321');
  });

  it('creates a new paciente, emits saved, displays success toast, and closes dialog', () => {
    const created: Paciente = {
      ...mockPaciente,
      id: 'pac-new',
      nome_completo: 'Mariana Oliveira',
      email: 'mariana@medicore.com',
      documento: '529.982.247-25',
    };
    pacientesServiceMock.criar.mockReturnValueOnce(of(created));
    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    setInput('#pac-nome', 'Mariana Oliveira');
    setInput('#pac-email', 'mariana@medicore.com');
    setInput('#pac-cpf', '52998224725');
    setInput('#pac-nasc', '1992-08-15');
    setInput('#pac-tel', '11987654321');

    const form = fixture.nativeElement.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(pacientesServiceMock.criar).toHaveBeenCalledWith({
      nome_completo: 'Mariana Oliveira',
      email: 'mariana@medicore.com',
      documento: '529.982.247-25',
      data_nascimento: '1992-08-15',
      telefone: '(11) 98765-4321',
      senha_inicial: 'Clinica@2026',
    });
    expect(savedSpy).toHaveBeenCalledWith(created);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Paciente cadastrado' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('handles edit mode with masked CPF, nullable database fields, disabled email, and calls atualizar', () => {
    const updated: Paciente = {
      ...mockPaciente,
      nome_completo: 'Lucas Mendes Silva',
      data_nascimento: '1994-05-18',
      telefone: '(11) 99123-4567',
    };
    pacientesServiceMock.atualizar.mockReturnValueOnce(of(updated));
    const savedSpy = vi.fn();
    component.saved.subscribe(savedSpy);

    fixture.componentRef.setInput('paciente', {
      ...mockPaciente,
      data_nascimento: null,
      telefone: null,
    });
    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Editar Paciente');
    expect((el.querySelector('#pac-email') as HTMLInputElement).disabled).toBe(true);
    expect(el.querySelector('#pac-senha')).toBeNull();

    setInput('#pac-nome', 'Lucas Mendes Silva');
    setInput('#pac-nasc', '1994-05-18');
    setInput('#pac-tel', '11991234567');

    const form = el.querySelector('form') as HTMLFormElement;
    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();

    expect(pacientesServiceMock.atualizar).toHaveBeenCalledWith(mockPaciente.id, {
      nome_completo: 'Lucas Mendes Silva',
      documento: '***.482.910-**',
      data_nascimento: '1994-05-18',
      telefone: '(11) 99123-4567',
    });
    expect(savedSpy).toHaveBeenCalledWith(updated);
    expect(messageService.add).toHaveBeenCalledWith(
      expect.objectContaining({ severity: 'success', summary: 'Paciente atualizado' }),
    );
    expect(component.visible()).toBe(false);
  });

  it('displays API errors without closing and closes on Cancelar click', () => {
    pacientesServiceMock.criar
      .mockReturnValueOnce(throwError(() => new Error('E-mail já cadastrado')))
      .mockReturnValueOnce(throwError(() => 'unexpected'));

    fixture.componentRef.setInput('visible', true);
    fixture.detectChanges();

    setInput('#pac-nome', 'Mariana Oliveira');
    setInput('#pac-email', 'mariana@medicore.com');
    setInput('#pac-cpf', '52998224725');
    setInput('#pac-nasc', '1992-08-15');
    setInput('#pac-tel', '11987654321');

    const el = fixture.nativeElement as HTMLElement;
    const form = el.querySelector('form') as HTMLFormElement;

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain('E-mail já cadastrado');
    expect(component.visible()).toBe(true);

    form.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Não foi possível salvar o paciente',
    );

    const cancelBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    cancelBtn?.click();
    fixture.detectChanges();
    expect(component.visible()).toBe(false);
  });
});
