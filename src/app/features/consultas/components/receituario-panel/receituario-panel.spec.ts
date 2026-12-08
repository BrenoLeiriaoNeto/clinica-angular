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

  it('filtra catálogo, permite trocar seleção, valida instruções > 500 chars e remove item do rascunho', () => {
    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET')
      .flush([
        ...mockMedicamentos,
        {
          ...mockMedicamentos[0]!,
          id: 'med-cat-2',
          codigo_sku: 'MED-002',
          nome: 'Losartana 50mg',
          principio_ativo: 'Losartana Potássica',
          quantidade_atual: 0,
          status: 'REPOSICAO',
        },
      ]);
    httpMock.expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET').flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    const medInput = el.querySelector<HTMLInputElement>('#rx-med-nome')!;

    // Filtra por SKU do segundo medicamento
    medInput.value = 'MED-002';
    medInput.dispatchEvent(new Event('input'));
    fixture.detectChanges();
    expect(el.querySelectorAll('.catalog-option').length).toBe(1);
    expect(el.textContent).toContain('Sem estoque');

    // Seleciona e depois troca
    el.querySelector<HTMLButtonElement>('.catalog-option')!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Sem saldo na clínica');
    expect(el.querySelector('#rx-med-nome')).toBeNull();

    const trocarBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Trocar'),
    );
    trocarBtn!.click();
    fixture.detectChanges();
    expect(el.querySelector('#rx-med-nome')).toBeTruthy();

    // Tenta adicionar item inválido (instruções > 500 caracteres)
    const medInputAgain = el.querySelector<HTMLInputElement>('#rx-med-nome')!;
    const dosagemInput = el.querySelector<HTMLInputElement>('#rx-dosagem')!;
    const freqInput = el.querySelector<HTMLInputElement>('#rx-frequencia')!;
    const instrucoesTextarea = el.querySelector<HTMLTextAreaElement>('#rx-instrucoes')!;

    medInputAgain.value = 'Ibuprofeno 600mg';
    medInputAgain.dispatchEvent(new Event('input'));
    dosagemInput.value = '1 comprimido';
    dosagemInput.dispatchEvent(new Event('input'));
    freqInput.value = '8/8h';
    freqInput.dispatchEvent(new Event('input'));
    instrucoesTextarea.value = 'X'.repeat(501);
    instrucoesTextarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();
    expect(el.querySelector('#rx-instrucoes-err')?.textContent).toContain(
      'Limite de 500 caracteres.',
    );
    expect(el.textContent).toContain('Itens no Receituário (0)');

    // Corrige instruções, adiciona, altera validade/observações e remove item
    instrucoesTextarea.value = 'Tomar após refeição';
    instrucoesTextarea.dispatchEvent(new Event('input'));
    el.querySelector<HTMLFormElement>('form')!.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    expect(el.textContent).toContain('Itens no Receituário (1)');
    expect(el.textContent).toContain('Rascunho não salvo');

    const validadeSelect = el.querySelector<HTMLSelectElement>('#rx-validade')!;
    validadeSelect.value = '60';
    validadeSelect.dispatchEvent(new Event('change'));
    const obsTextarea = el.querySelector<HTMLTextAreaElement>('#rx-obs-gerais')!;
    obsTextarea.value = 'Retornar em 7 dias';
    obsTextarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    el.querySelector<HTMLButtonElement>(
      'button[aria-label="Remover Ibuprofeno 600mg do receituário"]',
    )!.click();
    fixture.detectChanges();
    expect(el.textContent).toContain('Itens no Receituário (0)');
  });

  it('hidrata receituário existente, exige confirmação para remover via RPC e exibe modo leitura completo', () => {
    const existingRec: Receituario = {
      id: 'rec-99',
      consulta_id: 'cons-1',
      paciente_id: 'pac-1',
      medico_id: 'med-1',
      emitido_em: '2026-12-03T14:00:00Z',
      validade_ate: '2027-02-01T14:00:00Z', // 60 dias
      status: 'ATIVO',
      motivo_solicitacao_paciente: null,
      justificativa_medico: null,
      liberado_retroativamente_em: null,
      observacoes_gerais: 'Beber bastante água.',
      itens: [
        {
          id: 'it-1',
          receituario_id: 'rec-99',
          medicamento_id: 'med-cat-1',
          medicamento_nome: 'Amoxicilina 500mg',
          dosagem: '1 cápsula',
          frequencia: '8/8h',
          duracao_dias: 7,
          instrucoes: 'Após refeições',
        },
      ],
    };

    fixture.componentRef.setInput('consulta', openConsulta);
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET').flush([]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([existingRec]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Itens no Receituário (1)');
    expect(el.querySelector<HTMLSelectElement>('#rx-validade')?.value).toBe('60');

    // Abre diálogo de confirmação e cancela primeiro
    const removeBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Remover Receituário'),
    );
    removeBtn!.click();
    fixture.detectChanges();

    const cancelBtn = Array.from(document.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Cancelar'),
    );
    cancelBtn!.click();
    fixture.detectChanges();
    httpMock.expectNone((r) => r.url === `${restUrl}/rpc/remover_receituario`);

    // Abre novamente e confirma remoção
    removeBtn!.click();
    fixture.detectChanges();
    const confirmRemoveBtn = Array.from(
      document.querySelectorAll<HTMLButtonElement>('button'),
    ).find((b) => b.textContent?.includes('Confirmar Remoção'));
    confirmRemoveBtn!.click();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/rpc/remover_receituario` && r.method === 'POST')
      .flush(null);
    fixture.detectChanges();
    expect(el.textContent).toContain('Itens no Receituário (0)');

    // Modo somente leitura com receituário preenchido (em consulta finalizada)
    const roFixture = TestBed.createComponent(ReceituarioPanel);
    roFixture.componentRef.setInput('consulta', {
      ...openConsulta,
      id: 'cons-finalizada',
      finalizada_em: '2026-12-03T15:00:00Z',
    });
    roFixture.detectChanges();

    httpMock
      .expectOne((r) => r.url === `${restUrl}/medicamentos` && r.method === 'GET')
      .flush([]);
    httpMock
      .expectOne((r) => r.url === `${restUrl}/receituarios` && r.method === 'GET')
      .flush([{ ...existingRec, consulta_id: 'cons-finalizada' }]);
    roFixture.detectChanges();

    const roEl = roFixture.nativeElement as HTMLElement;
    expect(roEl.textContent).toContain('Amoxicilina 500mg');
    expect(roEl.textContent).toContain('Catálogo da Clínica');
    expect(roEl.textContent).toContain('Beber bastante água.');
    expect(roEl.querySelector('form')).toBeNull();
  });
});
