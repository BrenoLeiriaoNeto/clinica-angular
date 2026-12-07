import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { ReceituarioDetalhado } from '../../../consultas/models/receituario.model';
import { SolicitarReemissaoDialog } from './solicitar-reemissao-dialog';

describe('SolicitarReemissaoDialog', () => {
  let fixture: ComponentFixture<SolicitarReemissaoDialog>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const mockReceituario: ReceituarioDetalhado = {
    id: 'rec-venc-1',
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
        receituario_id: 'rec-venc-1',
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
      imports: [SolicitarReemissaoDialog],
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

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(SolicitarReemissaoDialog);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('bloqueia envio com motivo curto sem disparar HTTP e envia solicitação válida via RPC', () => {
    const requestedSpy = vi.fn();
    fixture.componentRef.setInput('receituario', mockReceituario);
    fixture.componentInstance.requested.subscribe(requestedSpy);
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    const textarea = document.querySelector('#reem-motivo') as HTMLTextAreaElement;
    const formEl = textarea.closest('form') as HTMLFormElement;

    // Motivo curto (< 10 caracteres) não dispara requisição
    textarea.value = 'curto';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(document.querySelector('#reem-motivo-err')).toBeTruthy();

    // Motivo válido dispara RPC + recarga do detalhe
    textarea.value = 'Uso contínuo de Losartana, medicação acabando antes do retorno';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    formEl.dispatchEvent(new Event('submit'));

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/solicitar_reemissao_receituario` && r.method === 'POST',
    );
    const updated: ReceituarioDetalhado = {
      ...mockReceituario,
      status: 'REEMISSAO_SOLICITADA',
      motivo_solicitacao_paciente: textarea.value,
    };
    rpcReq.flush(updated);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([updated]);

    expect(requestedSpy).toHaveBeenCalledWith(updated);
    expect(fixture.componentInstance.visible()).toBe(false);
  });

  it('exibe resumo dos medicamentos, trata erro HTTP na RPC e reseta erro ao fechar e reabrir', () => {
    fixture.componentRef.setInput('receituario', mockReceituario);
    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();

    expect(document.body.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(document.body.textContent).toContain('Losartana Potássica 50mg — 1 comprimido');

    const textarea = document.querySelector<HTMLTextAreaElement>('#reem-motivo')!;
    textarea.value = 'Preciso de nova via pois a medicação está no fim';
    textarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    textarea.closest('form')!.dispatchEvent(new Event('submit'));
    httpMock
      .expectOne(
        (r) => r.url === `${restUrl}/rpc/solicitar_reemissao_receituario` && r.method === 'POST',
      )
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();

    expect(document.querySelector('[role="alert"]')).toBeTruthy();
    expect(fixture.componentInstance.visible()).toBe(true);

    // Fecha via Cancelar e reabre: erro e texto devem ser resetados
    const cancelBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    cancelBtn!.click();
    fixture.detectChanges();
    expect(fixture.componentInstance.visible()).toBe(false);

    fixture.componentInstance.visible.set(true);
    fixture.detectChanges();
    expect(document.querySelector('[role="alert"]')).toBeNull();
    expect(document.querySelector<HTMLTextAreaElement>('#reem-motivo')?.value).toBe('');
  });
});
