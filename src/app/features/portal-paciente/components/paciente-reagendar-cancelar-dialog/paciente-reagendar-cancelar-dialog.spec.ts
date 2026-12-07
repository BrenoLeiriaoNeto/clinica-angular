import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { PacienteReagendarCancelarDialog } from './paciente-reagendar-cancelar-dialog';

describe('PacienteReagendarCancelarDialog', () => {
  let fixture: ComponentFixture<PacienteReagendarCancelarDialog>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-12-10T14:00:00Z',
    data_hora_fim: '2026-12-10T14:30:00Z',
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: '2026-12-05T10:00:00Z',
    atualizado_em: '2026-12-05T10:00:00Z',
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 9, 0, 0));

    await TestBed.configureTestingModule({
      imports: [PacienteReagendarCancelarDialog],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: signal<UserProfile | null>({
              id: 'pac-1',
              email: 'paciente@medicore.com',
              fullName: 'Lucas Mendes',
              role: 'PACIENTE',
            }).asReadonly(),
          },
        },
      ],
    }).compileComponents();

    TestBed.inject(ClockService).sync();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PacienteReagendarCancelarDialog);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('envia cancelamento via PATCH no modo DESMARCAR e emite updated', () => {
    const updatedSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', mockAgendamento);
    fixture.componentInstance.mode.set('DESMARCAR');
    fixture.componentInstance.updated.subscribe(updatedSpy);
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    const motivoEl = document.querySelector('#pac-canc-motivo') as HTMLTextAreaElement;
    expect(motivoEl).toBeTruthy();
    motivoEl.value = 'Viagem profissional de última hora';
    motivoEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = motivoEl.closest('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));

    const patchReq = httpMock.expectOne(
      (r) =>
        r.url === `${restUrl}/agendamentos` &&
        r.method === 'PATCH' &&
        r.params.get('id') === 'eq.ag-1',
    );
    expect(patchReq.request.body.status).toBe('CANCELADO');

    const cancelled: Agendamento = { ...mockAgendamento, status: 'CANCELADO' };
    patchReq.flush([cancelled]);

    expect(updatedSpy).toHaveBeenCalledWith(cancelled);
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('consulta slots livres e envia solicitação de reagendamento no modo REAGENDAR', () => {
    const updatedSpy = vi.fn();
    fixture.componentRef.setInput('agendamento', mockAgendamento);
    fixture.componentInstance.mode.set('REAGENDAR');
    fixture.componentInstance.updated.subscribe(updatedSpy);
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) => r.url === `${restUrl}/rpc/listar_horarios_ocupados_medico` && r.method === 'POST',
      )
      .flush([]);
    fixture.detectChanges();

    const firstSlot = document.querySelector('.slot-chip') as HTMLButtonElement | null;
    expect(firstSlot).toBeTruthy();
    firstSlot!.click();

    const motivoEl = document.querySelector('#pac-reag-motivo') as HTMLTextAreaElement;
    motivoEl.value = 'Prefiro mudar para outro horário';
    motivoEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = motivoEl.closest('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));

    const patchReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/agendamentos` && r.method === 'PATCH',
    );
    expect(patchReq.request.body.status).toBe('REAGENDAMENTO_SOLICITADO');

    const updated: Agendamento = { ...mockAgendamento, status: 'REAGENDAMENTO_SOLICITADO' };
    patchReq.flush([updated]);

    expect(updatedSpy).toHaveBeenCalledWith(updated);
  });

  it('exibe aviso de Falta Cobrada quando faltam menos de 2h para a consulta e valida motivo obrigatório', () => {
    // Clock está em 07/12/2026 09:00 -> consulta às 10:00 (1h de antecedência < 2h)
    const imminentStart = new Date(2026, 11, 7, 10, 0, 0).toISOString();
    const imminentEnd = new Date(2026, 11, 7, 10, 30, 0).toISOString();

    fixture.componentRef.setInput('agendamento', {
      ...mockAgendamento,
      data_hora_inicio: imminentStart,
      data_hora_fim: imminentEnd,
    } satisfies Agendamento);
    fixture.componentInstance.mode.set('DESMARCAR');
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Falta Cobrada');
    expect(document.body.textContent).toContain('Confirmar Falta Cobrada');

    // Tenta submeter sem motivo -> bloqueia HTTP e exibe erro
    const formEl = document.querySelector<HTMLFormElement>('#pac-panel-canc')!;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(document.querySelector('#pac-canc-motivo-err')).toBeTruthy();
    httpMock.expectNone((r) => r.url === `${restUrl}/agendamentos` && r.method === 'PATCH');

    // Preenche motivo e simula falha HTTP -> exibe alerta e mantém diálogo aberto
    const motivoEl = document.querySelector<HTMLTextAreaElement>('#pac-canc-motivo')!;
    motivoEl.value = 'Imprevisto médico de última hora';
    motivoEl.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    formEl.dispatchEvent(new Event('submit'));
    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'PATCH')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(document.querySelector('[role="alert"]')).toBeTruthy();
    expect(fixture.componentInstance.visible()).toBe(true);
  });

  it('exibe slotsError quando RPC de horários falha e limpa erro ao alternar de aba via switchMode', () => {
    fixture.componentRef.setInput('agendamento', mockAgendamento);
    fixture.componentInstance.mode.set('REAGENDAR');
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/rpc/listar_horarios_ocupados_medico`)
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(document.querySelector('div[role="alert"][aria-live="assertive"]')).toBeTruthy();
    expect(document.querySelectorAll('.slot-chip').length).toBe(0);

    // Alterna para aba Desmarcar -> limpa slotsError e submitError
    document.querySelector<HTMLButtonElement>('#pac-tab-canc')!.click();
    fixture.detectChanges();
    expect(document.querySelector('div[role="alert"][aria-live="assertive"]')).toBeNull();
  });
});
