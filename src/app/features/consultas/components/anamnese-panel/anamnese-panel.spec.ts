import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { Anamnese } from '../../models/anamnese.model';
import { AnamnesePanel } from './anamnese-panel';

describe('AnamnesePanel', () => {
  let fixture: ComponentFixture<AnamnesePanel>;
  let httpMock: HttpTestingController;

  const baseUrl = `${environment.supabaseUrl}/rest/v1/anamneses`;

  const mockAnamnese: Anamnese = {
    id: 'anam-1',
    paciente_id: 'pac-1',
    tipo_sanguineo: 'O+',
    alergias: 'Dipirona sódica (urticária leve)',
    condicoes_cronicas: 'Hipertensão arterial',
    medicacoes_uso_continuo: 'Losartana 50mg',
    cirurgias_previas: 'Apendicectomia (2016)',
    historico_familiar: 'Pai hipertenso',
    observacoes_gerais: 'Nega tabagismo',
    atualizado_por_id: 'med-1',
    criado_em: '2026-12-01T10:00:00Z',
    atualizado_em: '2026-12-01T14:30:00Z',
    atualizado_por: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
    },
  };

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnamnesePanel],
      providers: [provideHttpClient(), provideHttpClientTesting(), MessageService],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(AnamnesePanel);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('exibe alerta de alergias, dados clínicos e auditoria quando paciente já possui anamnese', () => {
    fixture.componentRef.setInput('pacienteId', 'pac-1');
    fixture.componentRef.setInput('pacienteNome', 'Lucas Mendes');
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === baseUrl && r.method === 'GET' && r.params.get('paciente_id') === 'eq.pac-1',
      )
      .flush([mockAnamnese]);

    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Atenção — Alergias registradas');
    expect(el.textContent).toContain('Dipirona sódica');
    expect(el.textContent).toContain('Losartana 50mg');
    expect(el.textContent).toContain('Dr. Henrique Vasconcelos');
    expect(el.textContent).toContain('Editar Anamnese');
  });

  it('permite cadastrar a primeira anamnese de um paciente sem ficha e emite anamneseSaved', () => {
    const savedSpy = vi.fn();
    fixture.componentRef.setInput('pacienteId', 'pac-novo');
    fixture.componentRef.setInput('pacienteNome', 'Mariana Costa');
    fixture.componentInstance.anamneseSaved.subscribe(savedSpy);
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === baseUrl && r.method === 'GET').flush([]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('ainda não possui ficha de anamnese');

    const fillBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Preencher Anamnese'),
    );
    expect(fillBtn).toBeTruthy();
    fillBtn!.click();
    fixture.detectChanges();

    const alergiasTextarea = el.querySelector('#anam-alergias') as HTMLTextAreaElement;
    alergiasTextarea.value = 'Penicilina';
    alergiasTextarea.dispatchEvent(new Event('input'));
    fixture.detectChanges();

    const formEl = el.querySelector('form') as HTMLFormElement;
    formEl.dispatchEvent(new Event('submit'));
    fixture.detectChanges();

    const postReq = httpMock.expectOne((r) => r.url === baseUrl && r.method === 'POST');
    expect(postReq.request.body.alergias).toBe('Penicilina');
    postReq.flush([
      { ...mockAnamnese, id: 'anam-2', paciente_id: 'pac-novo', alergias: 'Penicilina' },
    ]);
    fixture.detectChanges();

    expect(savedSpy).toHaveBeenCalledTimes(1);
    expect(el.textContent).toContain('Penicilina');
    expect(el.querySelector('form')).toBeNull();
  });

  it('oculta ações de criação/edição quando readOnly está ativo', () => {
    fixture.componentRef.setInput('pacienteId', 'pac-1');
    fixture.componentRef.setInput('readOnly', true);
    fixture.detectChanges();

    httpMock.expectOne((r) => r.url === baseUrl && r.method === 'GET').flush([mockAnamnese]);
    fixture.detectChanges();

    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).not.toContain('Editar Anamnese');
  });
});
