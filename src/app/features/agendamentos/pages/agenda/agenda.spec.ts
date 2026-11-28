import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile, UserRole } from '../../../../core/models/auth.model';
import { Agendamento, MedicoResumo } from '../../models/agendamento.model';
import { buildSlotRange, getNextBusinessDay } from '../../utils/agenda-rules';
import { AgendaPage } from './agenda';

describe('AgendaPage (Integração)', () => {
  let fixture: ComponentFixture<AgendaPage>;
  let httpMock: HttpTestingController;
  let userSignal: ReturnType<typeof signal<UserProfile | null>>;

  const mockRecepcionista: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'recepcao@medicore.com',
    fullName: 'Camila Andrade',
    role: 'RECEPCIONISTA',
  };

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  const mockMedico2: MedicoResumo = {
    id: '55555555-5555-5555-5555-555555555555',
    nome_completo: 'Dra. Beatriz Alencar',
    especialidade: 'Dermatologia',
    documento: 'CRM-SP 192.410',
    ativo: true,
  };

  const mockMedicos: MedicoResumo[] = [
    {
      id: mockMedico.id,
      nome_completo: mockMedico.fullName,
      especialidade: 'Clínica Geral / Cardiologia',
      documento: 'CRM-SP 148.920',
      ativo: true,
    },
    mockMedico2,
  ];

  const businessDay = getNextBusinessDay();
  const slot1000 = buildSlotRange(businessDay, '10:00');
  const slot1400 = buildSlotRange(businessDay, '14:00');

  const mockAgendamentos: Agendamento[] = [
    {
      id: 'ag-1',
      paciente_id: '44444444-4444-4444-4444-444444444444',
      medico_id: mockMedico.id,
      data_hora_inicio: slot1000.start.toISOString(),
      data_hora_fim: slot1000.end.toISOString(),
      status: 'CONFIRMADO',
      motivo_alteracao: null,
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: 'Retorno cardiológico',
      classificacao_triagem: 'URGENTE',
      notas_triagem: 'PA 14/9',
      criado_em: businessDay.toISOString(),
      atualizado_em: businessDay.toISOString(),
      paciente: {
        id: '44444444-4444-4444-4444-444444444444',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
      medico: {
        id: mockMedico.id,
        nome_completo: mockMedico.fullName,
        especialidade: 'Clínica Geral / Cardiologia',
        documento: 'CRM-SP 148.920',
      },
    },
    {
      id: 'ag-2',
      paciente_id: '44444444-4444-4444-4444-444444444444',
      medico_id: mockMedico.id,
      data_hora_inicio: slot1400.start.toISOString(),
      data_hora_fim: slot1400.end.toISOString(),
      status: 'REAGENDAMENTO_SOLICITADO',
      motivo_alteracao: 'Imprevisto no trabalho',
      horario_sugerido_paciente: null,
      cobrar_taxa_cancelamento: false,
      observacoes: null,
      classificacao_triagem: null,
      notas_triagem: null,
      criado_em: businessDay.toISOString(),
      atualizado_em: businessDay.toISOString(),
      paciente: {
        id: '44444444-4444-4444-4444-444444444444',
        nome_completo: 'Lucas Mendes',
        email: 'paciente@medicore.com',
        documento: '***.482.910-**',
        telefone: '(11) 99123-4567',
        data_nascimento: '1994-05-18',
      },
      medico: {
        id: mockMedico.id,
        nome_completo: mockMedico.fullName,
        especialidade: 'Clínica Geral / Cardiologia',
        documento: 'CRM-SP 148.920',
      },
    },
  ];

  beforeEach(async () => {
    userSignal = signal<UserProfile | null>(mockRecepcionista);

    await TestBed.configureTestingModule({
      imports: [AgendaPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
            hasAnyRole: (roles: UserRole[]) => {
              const role = userSignal()?.role;
              return role ? roles.includes(role) : false;
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AgendaPage);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('renderiza a grade de turnos para RECEPCIONISTA, troca de médico e exibe solicitações pendentes', () => {
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO',
      )
      .flush(mockMedicos);

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush(mockAgendamentos);

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.PACIENTE',
      )
      .flush([]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Turno da Manhã');
    expect(el.textContent).toContain('Turno da Tarde');
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Urgente (Amarelo)');
    expect(el.textContent).toContain('Novo Agendamento');

    const medicoSelect = el.querySelector('#agenda-medico-select') as HTMLSelectElement | null;
    expect(medicoSelect).toBeTruthy();
    medicoSelect!.value = mockMedico2.id;
    medicoSelect!.dispatchEvent(new Event('change'));
    fixture.detectChanges();

    expect(el.textContent).toContain('Dra. Beatriz Alencar');
    expect(el.textContent).not.toContain('Lucas Mendes');

    const solicitacoesTab = el.querySelector('#tab-solicitacoes') as HTMLButtonElement | null;
    expect(solicitacoesTab).toBeTruthy();
    solicitacoesTab!.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Imprevisto no trabalho');
  });

  it('mantém a agenda em modo consulta para MEDICO sem buscar pacientes nem exibir ações de recepção', () => {
    userSignal.set(mockMedico);
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO',
      )
      .flush(mockMedicos);

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush(mockAgendamentos);

    httpMock.expectNone(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
        r.params.get('role') === 'eq.PACIENTE',
    );

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).not.toContain('Novo Agendamento');
    expect(el.querySelector('#tab-solicitacoes')).toBeNull();
  });
});
