import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { Agendamento } from '../../../agendamentos/models/agendamento.model';
import { Consulta } from '../../models/consulta.model';
import { ConsultasPage } from './consultas';

describe('ConsultasPage (Integração)', () => {
  let fixture: ComponentFixture<ConsultasPage>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  const mockAgendamento: Agendamento = {
    id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: mockMedico.id,
    data_hora_inicio: '2026-12-02T14:00:00Z',
    data_hora_fim: '2026-12-02T14:30:00Z',
    status: 'CONFIRMADO',
    motivo_alteracao: null,
    horario_sugerido_paciente: null,
    cobrar_taxa_cancelamento: false,
    observacoes: null,
    classificacao_triagem: 'URGENTE',
    notas_triagem: 'Febre 38.5°C',
    criado_em: '2026-12-02T10:00:00Z',
    atualizado_em: '2026-12-02T10:00:00Z',
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      email: 'paciente@medicore.com',
      documento: '***.482.910-**',
      telefone: '(11) 99123-4567',
      data_nascimento: '1994-05-18',
    },
    medico: {
      id: mockMedico.id,
      nome_completo: mockMedico.fullName,
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
  };

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockMedico);

    await TestBed.configureTestingModule({
      imports: [ConsultasPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ConsultasPage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega atendimento selecionado, inicia consulta via RPC e exibe formulário de diagnóstico', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([mockAgendamento]);

    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/anamneses` && r.method === 'GET')
      .flush([
        {
          id: 'anam-1',
          paciente_id: 'pac-1',
          tipo_sanguineo: 'O+',
          alergias: 'Dipirona sódica',
          condicoes_cronicas: null,
          medicacoes_uso_continuo: null,
          cirurgias_previas: null,
          historico_familiar: null,
          observacoes_gerais: null,
          atualizado_por_id: mockMedico.id,
          criado_em: '2026-12-01T10:00:00Z',
          atualizado_em: '2026-12-01T10:00:00Z',
        },
      ]);

    const consultaGets = httpMock.match(
      (r) => r.url === `${restUrl}/consultas` && r.method === 'GET',
    );
    expect(consultaGets.length).toBe(2);
    consultaGets.forEach((req) => req.flush([]));

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Dipirona sódica');
    expect(el.textContent).toContain('Iniciar Atendimento');

    const startBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Iniciar Atendimento Agora'),
    );
    startBtn!.click();

    const startedConsulta: Consulta = {
      id: 'cons-1',
      agendamento_id: 'ag-1',
      paciente_id: 'pac-1',
      medico_id: mockMedico.id,
      queixa_evolucao: null,
      diagnostico: null,
      cid_codigo: null,
      conduta_orientacoes: null,
      iniciada_em: '2026-12-02T14:05:00Z',
      finalizada_em: null,
      criado_em: '2026-12-02T14:05:00Z',
      atualizado_em: '2026-12-02T14:05:00Z',
    };

    httpMock
      .expectOne((r) => r.url === `${restUrl}/rpc/iniciar_consulta` && r.method === 'POST')
      .flush(startedConsulta);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([{ ...mockAgendamento, status: 'EM_ATENDIMENTO' }]);

    fixture.detectChanges();

    expect(el.querySelector('#cons-diagnostico')).toBeTruthy();
  });
});
