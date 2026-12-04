import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import {
  Anamnese,
  AnamneseFormModel,
  hasAnamneseContent,
  isTipoSanguineo,
} from '../models/anamnese.model';
import { AnamneseService } from './anamnese.service';

describe('AnamneseService', () => {
  let service: AnamneseService;
  let httpMock: HttpTestingController;

  const baseUrl = `${environment.supabaseUrl}/rest/v1/anamneses`;

  const mockAnamnese: Anamnese = {
    id: 'anam-1',
    paciente_id: 'pac-1',
    tipo_sanguineo: 'O+',
    alergias: 'Dipirona sódica',
    condicoes_cronicas: 'Hipertensão arterial',
    medicacoes_uso_continuo: 'Losartana 50mg',
    cirurgias_previas: null,
    historico_familiar: null,
    observacoes_gerais: null,
    atualizado_por_id: 'med-1',
    criado_em: '2026-12-01T10:00:00Z',
    atualizado_em: '2026-12-01T10:00:00Z',
    atualizado_por: {
      id: 'med-1',
      nome_completo: 'Dr. Henrique Vasconcelos',
      especialidade: 'Cardiologia',
    },
  };

  const emptyForm: AnamneseFormModel = {
    tipo_sanguineo: '',
    alergias: '',
    condicoes_cronicas: '',
    medicacoes_uso_continuo: '',
    cirurgias_previas: '',
    historico_familiar: '',
    observacoes_gerais: '',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(AnamneseService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega anamnese existente por paciente_id e expõe alergias via computed', () => {
    let result: Anamnese | null = null;
    service.loadByPacienteId('pac-1').subscribe((res) => (result = res));

    const req = httpMock.expectOne(
      (r) => r.url === baseUrl && r.method === 'GET' && r.params.get('paciente_id') === 'eq.pac-1',
    );
    req.flush([mockAnamnese]);

    expect(result).toEqual(mockAnamnese);
    expect(service.currentAnamnese()).toEqual(mockAnamnese);
    expect(service.currentAlergias()).toBe('Dipirona sódica');
    expect(service.isLoading()).toBe(false);
  });

  it('retorna null quando paciente ainda não possui anamnese cadastrada', () => {
    let result: Anamnese | null | undefined;
    service.loadByPacienteId('pac-novo').subscribe((res) => (result = res));

    const req = httpMock.expectOne((r) => r.url === baseUrl && r.method === 'GET');
    req.flush([]);

    expect(result).toBeNull();
    expect(service.currentAnamnese()).toBeNull();
    expect(service.currentAlergias()).toBeNull();
  });

  it('define erro quando o carregamento HTTP falha', () => {
    let failed = false;
    service.loadByPacienteId('pac-1').subscribe({ error: () => (failed = true) });

    const req = httpMock.expectOne((r) => r.url === baseUrl && r.method === 'GET');
    req.flush({ message: 'Erro interno' }, { status: 500, statusText: 'Server Error' });

    expect(failed).toBe(true);
    expect(service.error()).toContain('Não foi possível carregar');
    expect(service.isLoading()).toBe(false);
  });

  it('rejeita envio completamente vazio sem disparar requisição HTTP', () => {
    let errorMessage = '';
    service.saveAnamnese('pac-1', emptyForm, null).subscribe({
      error: (err: Error) => (errorMessage = err.message),
    });

    expect(errorMessage).toContain('Preencha ao menos um campo clínico');
  });

  it('cria nova anamnese via POST quando existingId é null normalizando espaços para null', () => {
    let saved: Anamnese | undefined;
    service
      .saveAnamnese(
        'pac-1',
        {
          ...emptyForm,
          tipo_sanguineo: 'O+',
          alergias: '  Dipirona sódica  ',
          condicoes_cronicas: '   ',
        },
        null,
      )
      .subscribe((res) => (saved = res));

    const req = httpMock.expectOne((r) => r.url === baseUrl && r.method === 'POST');
    expect(req.request.body).toEqual({
      paciente_id: 'pac-1',
      tipo_sanguineo: 'O+',
      alergias: 'Dipirona sódica',
      condicoes_cronicas: null,
      medicacoes_uso_continuo: null,
      cirurgias_previas: null,
      historico_familiar: null,
      observacoes_gerais: null,
    });
    req.flush([mockAnamnese]);

    expect(saved).toEqual(mockAnamnese);
    expect(service.currentAnamnese()).toEqual(mockAnamnese);
  });

  it('atualiza anamnese existente via PATCH quando existingId é informado', () => {
    service.saveAnamnese('pac-1', { ...emptyForm, alergias: 'Penicilina' }, 'anam-1').subscribe();

    const req = httpMock.expectOne(
      (r) => r.url === baseUrl && r.method === 'PATCH' && r.params.get('id') === 'eq.anam-1',
    );
    expect(req.request.body).toEqual({
      tipo_sanguineo: null,
      alergias: 'Penicilina',
      condicoes_cronicas: null,
      medicacoes_uso_continuo: null,
      cirurgias_previas: null,
      historico_familiar: null,
      observacoes_gerais: null,
    });
    req.flush([{ ...mockAnamnese, alergias: 'Penicilina' }]);

    expect(service.currentAlergias()).toBe('Penicilina');
  });

  it('valida helpers do modelo, rejeita pacienteId vazio ou tipo sanguíneo inválido sem HTTP', () => {
    expect(isTipoSanguineo('AB-')).toBe(true);
    expect(isTipoSanguineo('X+')).toBe(false);
    expect(hasAnamneseContent(emptyForm)).toBe(false);
    expect(hasAnamneseContent({ ...emptyForm, observacoes_gerais: '  Atleta  ' })).toBe(true);

    let loadErr = '';
    service.loadByPacienteId('   ').subscribe({ error: (err: Error) => (loadErr = err.message) });
    expect(loadErr).toContain('Identificador de paciente inválido');

    let saveIdErr = '';
    service
      .saveAnamnese('  ', { ...emptyForm, alergias: 'Látex' }, null)
      .subscribe({ error: (err: Error) => (saveIdErr = err.message) });
    expect(saveIdErr).toContain('Identificador de paciente inválido');

    let tipoErr = '';
    service
      .saveAnamnese('pac-1', { ...emptyForm, tipo_sanguineo: 'INVALIDO' }, null)
      .subscribe({ error: (err: Error) => (tipoErr = err.message) });
    expect(tipoErr).toContain('Tipo sanguíneo inválido');
  });

  it('trata erro HTTP ao salvar anamnese e limpa estado completo via clear()', () => {
    let failed = false;
    service
      .saveAnamnese('pac-1', { ...emptyForm, alergias: 'Penicilina' }, 'anam-1')
      .subscribe({ error: () => (failed = true) });

    expect(service.isSubmitting()).toBe(true);

    const req = httpMock.expectOne((r) => r.url === baseUrl && r.method === 'PATCH');
    req.flush({ message: 'Erro RLS' }, { status: 403, statusText: 'Forbidden' });

    expect(failed).toBe(true);
    expect(service.isSubmitting()).toBe(false);
    expect(service.error()).toContain('Não foi possível atualizar a anamnese');

    service.clear();
    expect(service.currentAnamnese()).toBeNull();
    expect(service.loadedPacienteId()).toBeNull();
    expect(service.error()).toBeNull();
  });
});
