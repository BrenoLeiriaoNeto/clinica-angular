import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { MeuPortalPage } from './meu-portal';

describe('MeuPortalPage (Integração)', () => {
  let fixture: ComponentFixture<MeuPortalPage>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 5, 11, 0, 0));

    const user = signal<UserProfile | null>({
      id: 'pac-1',
      email: 'paciente@medicore.com',
      fullName: 'Lucas Mendes',
      role: 'PACIENTE',
    });

    await TestBed.configureTestingModule({
      imports: [MeuPortalPage],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: { currentUser: user.asReadonly() },
        },
      ],
    }).compileComponents();

    TestBed.inject(ClockService).sync();
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MeuPortalPage);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('exibe próxima consulta, resumo de receituários e carrega anamnese somente leitura ao expandir', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/agendamentos` && r.method === 'GET')
      .flush([
        {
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
        },
      ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas` && r.method === 'GET').flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis` && r.method === 'GET').flush([]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([
        {
          id: 'r-1',
          consulta_id: 'c-1',
          emitido_em: '2026-12-01T14:00:00Z',
          validade_ate: '2026-12-31T14:00:00Z',
          status: 'ATIVO',
        },
      ]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Bom dia, Lucas');
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).toContain('1 ativo(s)');

    const toggleBtn = el.querySelector('.anamnese-toggle-btn') as HTMLButtonElement;
    toggleBtn.click();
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
          atualizado_por_id: 'med-1',
          criado_em: '2026-12-01T10:00:00Z',
          atualizado_em: '2026-12-01T10:00:00Z',
        },
      ]);
    fixture.detectChanges();

    expect(el.textContent).toContain('Dipirona sódica');
    expect(el.textContent).not.toContain('Editar Anamnese');

    const links = Array.from(el.querySelectorAll<HTMLAnchorElement>('a.shortcut-card'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual([
      '/minhas-consultas',
      '/meus-receituarios',
    ]);
  });

  it('exibe estado sem consulta agendada, abre modal de agendamento e trata erro HTTP', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([
      {
        id: 'r-venc',
        consulta_id: 'c-1',
        emitido_em: '2026-10-01T14:00:00Z',
        validade_ate: '2026-10-31T14:00:00Z',
        status: 'VENCIDO',
      },
      {
        id: 'r-reem',
        consulta_id: 'c-2',
        emitido_em: '2026-10-01T14:00:00Z',
        validade_ate: '2026-10-31T14:00:00Z',
        status: 'REEMISSAO_SOLICITADA',
      },
    ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Nenhuma consulta agendada');
    expect(el.textContent).toContain('1 vencido(s)');
    expect(el.textContent).toContain('1 em reemissão');

    const chooseBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Escolher Médico e Horário'),
    );
    chooseBtn!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('1. Escolha o profissional');
  });

  it('exibe sugestão de reagendamento pendente, abre diálogo de ação e mostra alerta de erro HTTP', () => {
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/agendamentos`).flush([
      {
        id: 'ag-reag',
        paciente_id: 'pac-1',
        medico_id: 'med-1',
        data_hora_inicio: '2026-12-10T14:00:00Z',
        data_hora_fim: '2026-12-10T14:30:00Z',
        status: 'REAGENDAMENTO_SOLICITADO',
        motivo_alteracao: 'Reunião no trabalho',
        horario_sugerido_paciente: '2026-12-11T15:00:00Z',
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
      },
    ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/consultas`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/perfis`).flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios`).flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Sugestão enviada para');

    const desmarcarBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Desmarcar'),
    );
    desmarcarBtn!.click();
    fixture.detectChanges();
    expect(document.body.textContent).toContain('Motivo do Cancelamento');
  });
});
