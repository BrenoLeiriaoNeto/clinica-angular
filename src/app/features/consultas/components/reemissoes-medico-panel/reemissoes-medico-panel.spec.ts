import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { ReceituarioDetalhado } from '../../models/receituario.model';
import { ReceituariosService } from '../../services/receituarios.service';
import { ReemissoesMedicoPanel } from './reemissoes-medico-panel';

describe('ReemissoesMedicoPanel', () => {
  let fixture: ComponentFixture<ReemissoesMedicoPanel>;
  let service: ReceituariosService;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const pendingRec: ReceituarioDetalhado = {
    id: 'rec-pend-1',
    consulta_id: 'cons-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    emitido_em: '2026-10-01T14:00:00Z',
    validade_ate: '2026-10-31T14:00:00Z',
    status: 'REEMISSAO_SOLICITADA',
    motivo_solicitacao_paciente: 'Preciso continuar a Losartana até o retorno',
    justificativa_medico: null,
    liberado_retroativamente_em: null,
    paciente: {
      id: 'pac-1',
      nome_completo: 'Lucas Mendes',
      documento: '***.482.910-**',
    },
    itens: [
      {
        id: 'i-1',
        receituario_id: 'rec-pend-1',
        medicamento_id: 'med-3',
        medicamento_nome: 'Losartana Potássica 50mg',
        dosagem: '1 comprimido',
        frequencia: 'A cada 24 horas',
        duracao_dias: 30,
        instrucoes: null,
      },
    ],
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReemissoesMedicoPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService],
    }).compileComponents();

    service = TestBed.inject(ReceituariosService);
    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReemissoesMedicoPanel);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('aprova solicitação de reemissão via RPC e remove da fila pendente', () => {
    service.loadSolicitacoesReemissaoMedico('med-1').subscribe();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([pendingRec]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Lucas Mendes');
    expect(el.textContent).toContain('Preciso continuar a Losartana');

    const approveBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Aprovar e Reemitir'),
    );
    approveBtn!.click();
    fixture.detectChanges();

    const confirmBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirmar Reemissão'),
    );
    expect(confirmBtn).toBeTruthy();
    confirmBtn!.click();

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/responder_reemissao_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body.p_aprovar).toBe(true);
    expect(rpcReq.request.body.p_validade_dias).toBe(30);
    rpcReq.flush({ ...pendingRec, status: 'REEMITIDO' });

    fixture.detectChanges();
    expect(service.solicitacoesReemissao().length).toBe(0);
    expect(el.textContent).toContain('Nenhuma solicitação de reemissão pendente');
  });
});
