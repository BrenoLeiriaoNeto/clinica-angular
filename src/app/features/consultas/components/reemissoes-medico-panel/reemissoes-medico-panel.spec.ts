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

  it('valida justificativa na recusa, altera validade na aprovação, emite resolved e trata erro HTTP', () => {
    const resolvedSpy = vi.fn();
    fixture.componentInstance.resolved.subscribe(resolvedSpy);

    service.loadSolicitacoesReemissaoMedico('med-1').subscribe();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([
        {
          ...pendingRec,
          consulta: {
            id: 'cons-1',
            diagnostico: 'Hipertensão arterial sistêmica',
            cid_codigo: 'I10',
            finalizada_em: '2026-10-01T14:25:00Z',
          },
        },
      ]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('[I10]');
    expect(el.textContent).toContain('Hipertensão arterial sistêmica');

    // Abre modal de RECUSA
    const rejectBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Recusar'),
    );
    rejectBtn!.click();
    fixture.detectChanges();

    const textarea = document.querySelector<HTMLTextAreaElement>('#dec-justificativa')!;
    const formEl = textarea.closest('form') as HTMLFormElement;

    // Tenta submeter vazio -> exibe erro e não dispara HTTP
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(document.querySelector('#dec-justificativa-err')).toBeTruthy();
    httpMock.expectNone((r) => r.url === `${restUrl}/rpc/responder_reemissao_receituario`);

    // Preenche justificativa válida e simula erro HTTP primeiro
    textarea.value = 'Necessária nova avaliação presencial antes de renovar.';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    formEl.dispatchEvent(new Event('submit'));

    httpMock
      .expectOne(
        (r) => r.url === `${restUrl}/rpc/responder_reemissao_receituario` && r.method === 'POST',
      )
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(document.querySelector('[role="alert"]')).toBeTruthy();

    // Tenta novamente e conclui recusa com sucesso
    formEl.dispatchEvent(new Event('submit'));
    const rejectRpc = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/responder_reemissao_receituario` && r.method === 'POST',
    );
    expect(rejectRpc.request.body.p_aprovar).toBe(false);
    rejectRpc.flush({ ...pendingRec, status: 'RECUSADO' });
    fixture.detectChanges();

    expect(resolvedSpy).toHaveBeenCalledTimes(1);
    expect(service.solicitacoesReemissao().length).toBe(0);
  });

  it('permite alterar validade e informar observação opcional ao aprovar reemissão', () => {
    service.loadSolicitacoesReemissaoMedico('med-1').subscribe();
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([pendingRec]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const approveBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Aprovar e Reemitir'),
    );
    approveBtn!.click();
    fixture.detectChanges();

    const validadeSelect = document.querySelector<HTMLSelectElement>('#dec-validade')!;
    validadeSelect.value = '60';
    validadeSelect.dispatchEvent(new Event('change'));

    const obsField = document.querySelector<HTMLTextAreaElement>('#dec-justificativa')!;
    obsField.value = 'Aprovado por 60 dias até próxima consulta.';
    obsField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    obsField.closest('form')!.dispatchEvent(new Event('submit'));

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/responder_reemissao_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body).toEqual({
      p_receituario_id: 'rec-pend-1',
      p_aprovar: true,
      p_justificativa: 'Aprovado por 60 dias até próxima consulta.',
      p_validade_dias: 60,
    });
    rpcReq.flush({ ...pendingRec, status: 'REEMITIDO' });
    fixture.detectChanges();
    expect(service.solicitacoesReemissao().length).toBe(0);
  });
});
