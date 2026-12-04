import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { Consulta } from '../../models/consulta.model';
import { Receituario } from '../../models/receituario.model';
import { ReceituarioPanel } from './receituario-panel';
import { Medicamento } from '../../../estoque/models/estoque.model';

describe('ReceituarioPanel', () => {
  let fixture: ComponentFixture<ReceituarioPanel>;
  let httpMock: HttpTestingController;

  const restUrl = `${environment.supabaseUrl}/rest/v1`;

  const openConsulta: Consulta = {
    id: 'cons-1',
    agendamento_id: 'ag-1',
    paciente_id: 'pac-1',
    medico_id: 'med-1',
    queixa_evolucao: 'Dor de garganta',
    diagnostico: null,
    cid_codigo: null,
    conduta_orientacoes: null,
    iniciada_em: '2026-12-03T14:00:00Z',
    finalizada_em: null,
    criado_em: '2026-12-03T14:00:00Z',
    atualizado_em: '2026-12-03T14:00:00Z',
  };

  const mockMedicamentos: Medicamento[] = [
    {
      id: 'med-cat-1',
      codigo_sku: 'MED-001',
      nome: 'Amoxicilina 500mg',
      principio_ativo: 'Amoxicilina Tri-hidratada',
      unidade_medida: 'Caixa c/ 21 caps',
      quantidade_atual: 32,
      estoque_minimo: 50,
      status: 'REPOSICAO',
      ativo: true,
      criado_em: '2026-12-01T10:00:00Z',
      atualizado_em: '2026-12-01T10:00:00Z',
    },
  ];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ReceituarioPanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ReceituarioPanel);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('permite montar receita híbrida (estoque + externo) e salvar via RPC', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.componentRef.setInput('alergias', 'Dipirona sódica');
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET')
      .flush(mockMedicamentos);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Dipirona sódica');
    expect(el.textContent).toContain('Amoxicilina 500mg');

    // 1) Seleciona item do catálogo da clínica
    const catalogBtn = el.querySelector('.catalog-option') as HTMLButtonElement;
    catalogBtn.click();
    fixture.detectChanges();

    const dosagemInput = el.querySelector('#rx-dosagem') as HTMLInputElement;
    const freqInput = el.querySelector('#rx-frequencia') as HTMLInputElement;
    dosagemInput.value = '1 cápsula (500mg)';
    dosagemInput.dispatchEvent(new Event('input'));
    freqInput.value = 'A cada 8 horas';
    freqInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = el.querySelector('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    // 2) Adiciona medicamento externo digitado livremente
    const medInput = el.querySelector('#rx-med-nome') as HTMLInputElement;
    medInput.value = 'Vitamina C 500mg';
    medInput.dispatchEvent(new Event('input'));
    dosagemInput.value = '1 comprimido';
    dosagemInput.dispatchEvent(new Event('input'));
    freqInput.value = '1x ao dia';
    freqInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(el.textContent).toContain('Itens no Receituário (2)');
    expect(el.textContent).toContain('Catálogo da Clínica');
    expect(el.textContent).toContain('Farmácia Externa');

    // 3) Salva via RPC
    const saveBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Salvar Receituário'),
    );
    saveBtn!.click();

    const rpcReq = httpMock.expectOne(
      (r) => r.url === `${restUrl}/rpc/salvar_receituario` && r.method === 'POST',
    );
    expect(rpcReq.request.body.p_itens.length).toBe(2);
    expect(rpcReq.request.body.p_itens[0].medicamento_id).toBe('med-cat-1');
    expect(rpcReq.request.body.p_itens[1].medicamento_id).toBeNull();

    const savedRec: Receituario = {
      id: 'rec-1',
      consulta_id: 'cons-1',
      paciente_id: 'pac-1',
      medico_id: 'med-1',
      emitido_em: '2026-12-03T14:15:00Z',
      validade_ate: '2027-01-02T14:15:00Z',
      status: 'ATIVO',
      motivo_solicitacao_paciente: null,
      justificativa_medico: null,
      liberado_retroativamente_em: null,
      observacoes_gerais: null,
      itens: [
        {
          id: 'i-1',
          receituario_id: 'rec-1',
          medicamento_id: 'med-cat-1',
          medicamento_nome: 'Amoxicilina 500mg',
          dosagem: '1 cápsula (500mg)',
          frequencia: 'A cada 8 horas',
          duracao_dias: 7,
          instrucoes: null,
        },
        {
          id: 'i-2',
          receituario_id: 'rec-1',
          medicamento_id: null,
          medicamento_nome: 'Vitamina C 500mg',
          dosagem: '1 comprimido',
          frequencia: '1x ao dia',
          duracao_dias: 7,
          instrucoes: null,
        },
      ],
    };
    rpcReq.flush(savedRec);

    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([savedRec]);
    fixture.detectChanges();

    expect(el.textContent).not.toContain('Rascunho não salvo');
  });

  it('exibe modo somente leitura quando a consulta já está finalizada', () => {
    fixture.componentRef.setInput('consulta', {
      ...openConsulta,
      finalizada_em: '2026-12-03T14:30:00Z',
    });
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET').flush([]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Nenhum receituário foi emitido para esta consulta.');
    expect(el.querySelector('form')).toBeNull();
  });
});
