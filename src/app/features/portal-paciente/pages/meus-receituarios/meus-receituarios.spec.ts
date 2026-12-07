import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ClockService } from '../../../../core/time/clock.service';
import { ReceituarioDetalhado } from '../../../consultas/models/receituario.model';
import { MeusReceituariosPage } from './meus-receituarios';

describe('MeusReceituariosPage (Integração)', () => {
  let fixture: ComponentFixture<MeusReceituariosPage>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const vencida: ReceituarioDetalhado = {
    id: 'rec-venc',
    consulta_id: 'cons-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    emitido_em: '2026-10-01T14:00:00Z',
    validade_ate: '2026-10-31T14:00:00Z',
    status: 'VENCIDO',
    motivo_solicitacao_paciente: null,
    justificativa_medico: null,
    liberado_retroativamente_em: null,
    medico: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
      documento: 'CRM-SP 148.920',
    },
    itens: [
      {
        id: 'i-1',
        receituario_id: 'rec-venc',
        medicamento_id: 'med-3',
        medicamento_nome: 'Losartana Potássica 50mg',
        dosagem: '1 comprimido',
        frequencia: 'A cada 24 horas',
        duracao_dias: 30,
        instrucoes: 'Tomar pela manhã.',
      },
    ],
  };

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 7, 13, 0, 0));

    await TestBed.configureTestingModule({
      imports: [MeusReceituariosPage],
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
    fixture = TestBed.createComponent(MeusReceituariosPage);
  });

  afterEach(() => {
    httpMock.verify();
    vi.useRealTimers();
  });

  it('exibe trava de receita vencida e envia solicitação de reemissão via RPC', () => {
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([vencida]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Losartana Potássica 50mg');
    expect(el.textContent).toContain('Receita com validade expirada');

    const renewBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Solicitar Reemissão'),
    );
    expect(renewBtn).toBeTruthy();
    renewBtn!.click();
    fixture.detectChanges();

    const textarea = document.querySelector('#reem-motivo') as HTMLTextAreaElement;
    textarea.value = 'Medicação de uso contínuo acabando antes do retorno';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = textarea.closest('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/solicitar_reemissao_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body).toEqual({
      p_receituario_id: 'rec-venc',
      p_motivo: 'Medicação de uso contínuo acabando antes do retorno',
    });

    const updated: ReceituarioDetalhado = {
      ...vencida,
      status: 'REEMISSAO_SOLICITADA',
      motivo_solicitacao_paciente: 'Medicação de uso contínuo acabando antes do retorno',
    };
    rpcReq.flush(updated);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([updated]);
    fixture.detectChanges();

    expect(el.textContent).toContain('Reemissão em análise pelo médico');
  });
});
