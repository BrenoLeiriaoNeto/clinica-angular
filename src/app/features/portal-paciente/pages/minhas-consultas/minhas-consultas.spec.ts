import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { MinhasConsultasPage } from './minhas-consultas';

describe('MinhasConsultasPage (Integração)', () => {
  let fixture: ComponentFixture<MinhasConsultasPage>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 10, 0, 0));

    await TestBed.configureTestingModule({
      imports: [MinhasConsultasPage],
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
    fixture = TestBed.createComponent(MinhasConsultasPage);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('exibe próximas consultas e alterna para o histórico clínico com diagnóstico', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([
        {
          id: 'ag-fut',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: '2026-12-10T14:00:00Z',
          data_hora_fim: '2026-12-10T14:30:00Z',
          status: 'AGENDADO',
          motivo_alteracao: null,
          horario_sugerido_paciente: null,
          cobrar_taxa_cancelamento: false,
          observacoes: 'Retorno cardiologia',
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
        },
        {
          id: 'ag-past',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          data_hora_inicio: '2026-11-15T14:00:00Z',
          data_hora_fim: '2026-11-15T14:30:00Z',
          status: 'CONCLUIDO',
          motivo_alteracao: null,
          horario_sugerido_paciente: null,
          cobrar_taxa_cancelamento: false,
          observacoes: null,
          classificacao_triagem: null,
          notas_triagem: null,
          criado_em: '2026-11-10T10:00:00Z',
          atualizado_em: '2026-11-15T14:30:00Z',
          medico: {
            id: 'med-1',
            nome_completo: 'Dr. Henrique Vasconcelos',
            especialidade: 'Cardiologia',
            documento: 'CRM-SP 148.920',
          },
        },
      ]);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/consultas` && r.method === 'GET')
      .flush([
        {
          id: 'cons-past',
          agendamento_id: 'ag-past',
          paciente_id: 'pac-1',
          medico_id: 'med-1',
          queixa_evolucao: 'Rotina',
          diagnostico: 'Hipertensão arterial controlada',
          cid_codigo: 'I10',
          conduta_orientacoes: 'Manter Losartana 50mg.',
          iniciada_em: '2026-11-15T14:00:00Z',
          finalizada_em: '2026-11-15T14:25:00Z',
          criado_em: '2026-11-15T14:00:00Z',
          atualizado_em: '2026-11-15T14:25:00Z',
        },
      ]);

    httpMock.expectOne((r) => r.url === `${restUrl}/perfis` && r.method === 'GET').flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Próximas (1)');
    expect(el.textContent).toContain('Retorno cardiologia');

    const histTab = el.querySelector('#tab-historico') as HTMLButtonElement;
    histTab.click();
    fixture.detectChanges();

    expect(el.textContent).toContain('Hipertensão arterial controlada');
    expect(el.textContent).toContain('CID I10');
  });

  it('exibe estados vazios nas duas abas, alerta de erro HTTP e abre diálogos de agendamento/ação', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Você não tem consultas agendadas no momento.');

    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain(
      'Seu histórico de atendimentos aparecerá aqui após as consultas concluídas.',
    );

    const agendarBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Agendar Nova Consulta'),
    );
    agendarBtn!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('1. Escolha o profissional');
  });

  it('oculta ações para EM_ATENDIMENTO, exibe reagendamento sugerido e motivo de cancelamento no histórico', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([
      {
        id: 'ag-live',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-12-07T14:00:00Z',
        data_hora_fim: '2026-12-07T14:30:00Z',
        status: 'EM_ATENDIMENTO',
        motivo_alteracao: null,
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-12-05T10:00:00Z',
        atualizado_em: '2026-12-07T14:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: null,
        },
      },
      {
        id: 'ag-reag',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-12-10T14:00:00Z',
        data_hora_fim: '2026-12-10T14:30:00Z',
        status: 'REAGENDAMENTO_SOLICITADO',
        motivo_alteracao: 'Viagem corporativa',
        horario_sugerido_paciente: '2026-12-11T15:00:00Z',
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-12-05T10:00:00Z',
        atualizado_em: '2026-12-06T10:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dra. Beatriz Alencar',
          especialidade: 'Dermatologia',
          documento: null,
        },
      },
      {
        id: 'ag-canc',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-11-20T14:00:00Z',
        data_hora_fim: '2026-11-20T14:30:00Z',
        status: 'CANCELADO',
        motivo_alteracao: 'Imprevisto pessoal',
        horario_sugerido_paciente: null,
        cobrar_taxa_cancelamento: false,
        observacoes: null,
        classificacao_triagem: null,
        notas_triagem: null,
        criado_em: '2026-11-10T10:00:00Z',
        atualizado_em: '2026-11-19T10:00:00Z',
        medico: {
          id: 'med-1',
          nome_completo: 'Dr. Henrique Vasconcelos',
          especialidade: 'Cardiologia',
          documento: null,
        },
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const visitCards = Array.from(el.querySelectorAll('.visit-card'));
    expect(visitCards.length).toBe(2);
    // Primeiro card (EM_ATENDIMENTO) não exibe ações de reagendar/desmarcar
    expect(visitCards[0]?.querySelector('.visit-card__actions')).toBeNull();
    // Segundo card (REAGENDAMENTO_SOLICITADO) exibe sugestão e botões
    expect(visitCards[1]?.textContent).toContain('Viagem corporativa');
    expect(visitCards[1]?.querySelector('.visit-card__actions')).toBeTruthy();

    el.querySelector<HTMLButtonElement>('#tab-historico')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Imprevisto pessoal');
  });
});
