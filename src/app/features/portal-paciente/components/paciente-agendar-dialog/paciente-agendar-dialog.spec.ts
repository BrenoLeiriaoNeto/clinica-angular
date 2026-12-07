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
import { MedicoVitrine } from '../../models/portal-paciente.model';
import { PacienteAgendarDialog } from './paciente-agendar-dialog';

describe('PacienteAgendarDialog', () => {
  let fixture: ComponentFixture<PacienteAgendarDialog>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockMedicos: MedicoVitrine[] = [
    {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
    {
      id: 'med-2',
      nome_completo: 'Dra. Beatriz Alencar',
      especialidade: 'Dermatologia',
      documento: 'CRM-SP 192.410',
    },
  ];

  const mockCreated: Agendamento = {
    id: 'ag-novo',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    data_hora_inicio: '2026-12-08T14:00:00Z',
    data_hora_fim: '2026-12-08T14:30:00Z',
    status: 'AGENDADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: 'Check-up anual',
    classificacao_triagem: null,
    notas_triagem: null,
    criado_em: '2026-12-07T11:00:00Z',
    atualizado_em: '2026-12-07T11:00:00Z',
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 8, 0, 0));

    await TestBed.configureTestingModule({
      imports: [PacienteAgendarDialog],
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
    fixture = TestBed.createComponent(PacienteAgendarDialog);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('consulta horários ocupados via RPC, permite selecionar chip livre e agenda consulta', () => {
    const createdSpy = vi.fn();
    fixture.componentRef.setInput('medicos', mockMedicos);
    fixture.componentRef.setInput('especialidades', ['Cardiologia', 'Dermatologia']);
    fixture.componentInstance.appointmentCreated.subscribe(createdSpy);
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
    fixture.detectChanges();

    const obsTextarea = document.querySelector('#pac-ag-obs') as HTMLTextAreaElement;
    obsTextarea.value = 'Check-up anual';
    obsTextarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = obsTextarea.closest('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));

    const postReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/agendamentos` && r.method === 'POST',
    );
    expect(postReq.request.body.medico_id).toBe('med-1');
    expect(postReq.request.body.status).toBe('AGENDADO');
    postReq.flush([mockCreated]);

    expect(createdSpy).toHaveBeenCalledWith(mockCreated);
    expect(fixture.componentInstance.visible()).toBe(false);
  });
});
