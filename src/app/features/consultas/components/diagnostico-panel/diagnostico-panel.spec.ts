import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { Consulta } from '../../models/consulta.model';
import { DiagnosticoPanel } from './diagnostico-panel';

describe('DiagnosticoPanel', () => {
  let fixture: ComponentFixture<DiagnosticoPanel>;
  let httpMock: HttpTestingController;

  const consultasUrl = `${environment.supabaseUrl}/rest/v1/consultas`;
  const rpcUrl = `${environment.supabaseUrl}/rest/v1/rpc`;

  const openConsulta: Consulta = {
    id: 'cons-1',
    agendamento_id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    queixa_evolucao: 'Cefaleia frontal',
    diagnostico: null,
    cid_codigo: null,
    conduta_orientacoes: null,
    iniciada_em: '2026-12-02T14:00:00Z',
    finalizada_em: null,
    criado_em: '2026-12-02T14:00:00Z',
    atualizado_em: '2026-12-02T14:00:00Z',
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DiagnosticoPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(DiagnosticoPanel);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('salva rascunho e finaliza consulta após confirmação', () => {
    const finalizedSpy = vi.fn();
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.componentInstance.consultaFinalized.subscribe(finalizedSpy);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const diagField = el.querySelector('#cons-diagnostico') as HTMLTextAreaElement;
    const cidField = el.querySelector('#cons-cid') as HTMLInputElement;

    diagField.value = 'Enxaqueca sem aura';
    diagField.dispatchEvent(new Event('input'));
    cidField.value = 'g43.0';
    cidField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();

    const patchReq = httpMock.expectOne((r) => r.url === consultasUrl && r.method === 'PATCH');
    expect(patchReq.request.body.cid_codigo).toBe('G43.0');
    patchReq.flush([{ ...openConsulta, diagnostico: 'Enxaqueca sem aura', cid_codigo: 'G43.0' }]);

    const formEl = el.querySelector('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const confirmBtn = Array.from(document.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Confirmar e Finalizar'),
    );
    expect(confirmBtn).toBeTruthy();
    confirmBtn!.click();

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST',
    );
    const finalized: Consulta = {
      ...openConsulta,
      diagnostico: 'Enxaqueca sem aura',
      cid_codigo: 'G43.0',
      finalizada_em: '2026-12-02T14:25:00Z',
    };
    rpcReq.flush(finalized);

    expect(finalizedSpy).toHaveBeenCalledWith(finalized);
  });

  it('renderiza prontuário em modo somente leitura quando finalizada_em está preenchido', () => {
    fixture.componentRef.setInput('consulta', {
      ...openConsulta,
      diagnostico: 'Hipertensão controlada',
      cid_codigo: 'I10',
      finalizada_em: '2026-12-02T14:30:00Z',
    });
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Prontuário finalizado');
    expect(el.textContent).toContain('CID-10: I10');
    expect(el.textContent).toContain('Hipertensão controlada');
    expect(el.querySelector('form')).toBeNull();
  });

  it('valida campos obrigatórios na finalização, bloqueia rascunho acima do limite e permite cancelar diálogo', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const formEl = el.querySelector<HTMLFormElement>('form')!;
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    const cidField = el.querySelector<HTMLInputElement>('#cons-cid')!;

    // 1) Tenta finalizar sem diagnóstico
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Revise os campos obrigatórios antes de finalizar a consulta.',
    );
    expect(diagField.getAttribute('aria-invalid')).toBe('true');

    // 2) Tenta salvar rascunho com CID acima de 15 caracteres
    cidField.value = 'CID-MUITO-LONGO-12345';
    cidField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')?.textContent).toContain(
      'Um ou mais campos excederam o limite de caracteres.',
    );
    expect(cidField.getAttribute('aria-invalid')).toBe('true');

    // 3) Corrige CID e diagnóstico, abre modal e clica em Revisar
    cidField.value = 'G43.0';
    cidField.dispatchEvent(new Event('input'));
    diagField.value = 'Enxaqueca sem aura confirmada';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const reviewBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Revisar'),
    );
    expect(reviewBtn).toBeTruthy();
    reviewBtn!.click();
    fixture.detectChanges();

    // Nenhuma requisição HTTP foi disparada
    httpMock.expectNone((r) => r.url === `${rpcUrl}/finalizar_consulta`);
  });

  it('exibe alerta de erro quando falha ao salvar rascunho ou finalizar consulta', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const diagField = el.querySelector<HTMLTextAreaElement>('#cons-diagnostico')!;
    diagField.value = 'Faringite viral aguda';
    diagField.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const draftBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Salvar Rascunho'),
    );
    draftBtn!.click();
    httpMock
      .expectOne((r) => r.url === consultasUrl && r.method === 'PATCH')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeTruthy();

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const confirmBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent?.includes('Confirmar e Finalizar'),
    );
    confirmBtn!.click();
    httpMock
      .expectOne((r) => r.url === `${rpcUrl}/finalizar_consulta` && r.method === 'POST')
      .flush({}, { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el.querySelector('[role="alert"]')).toBeTruthy();
  });
});
