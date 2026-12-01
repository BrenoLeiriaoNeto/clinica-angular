import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { environment } from '../../../../environments/environment';
import { Paciente } from '../models/paciente.model';
import { PacientesService } from './pacientes.service';
import { ClockService } from '../../../core/time/clock.service';

describe('PacientesService', () => {
  let service: PacientesService;
  let httpMock: HttpTestingController;

  const mockLucas: Paciente = {
    id: '44444444-4444-4444-4444-444444444444',
    email: 'paciente@medicore.com',
    nome_completo: 'Lucas Mendes',
    role: 'PACIENTE',
    documento: '***.482.910-**',
    data_nascimento: '1994-05-18',
    telefone: '(11) 99123-4567',
    ativo: true,
    criado_em: '2026-11-20T10:00:00Z',
    atualizado_em: '2026-11-20T10:00:00Z',
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });

    service = TestBed.inject(PacientesService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('carrega pacientes apenas ao assinar o Observable e atualiza isLoading', () => {
    const request$ = service.loadPacientes();
    expect(service.isLoading()).toBe(false);

    request$.subscribe();
    expect(service.isLoading()).toBe(true);

    const req = httpMock.expectOne(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
        r.method === 'GET' &&
        r.params.get('role') === 'eq.PACIENTE',
    );
    req.flush([mockLucas]);

    expect(service.isLoading()).toBe(false);
    expect(service.pacientes().length).toBe(1);
    expect(service.pacientesAtivos().length).toBe(1);
  });

  it('rejeita CPF inválido e data de nascimento futura antes de chamar a RPC', () => {
    let cpfError = '';
    service
      .criar({
        nome_completo: 'Ana Paula Silva',
        email: 'ana@medicore.com',
        documento: '111.111.111-11',
        data_nascimento: '1990-04-10',
        telefone: '11988887777',
        senha_inicial: 'Clinica@2026',
      })
      .subscribe({ error: (err: Error) => (cpfError = err.message) });

    expect(cpfError).toContain('CPF válido');

    let dateError = '';
    service
      .criar({
        nome_completo: 'Ana Paula Silva',
        email: 'ana@medicore.com',
        documento: '52998224725',
        data_nascimento: '2099-01-01',
        telefone: '11988887777',
        senha_inicial: 'Clinica@2026',
      })
      .subscribe({ error: (err: Error) => (dateError = err.message) });

    expect(dateError).toContain('data de nascimento');
    httpMock.expectNone(`${environment.supabaseUrl}/rest/v1/rpc/cadastrar_paciente`);
  });

  it('chama RPC cadastrar_paciente com campos formatados e ordena o signal', () => {
    service.loadPacientes().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`)
      .flush([mockLucas]);

    service
      .criar({
        nome_completo: 'Ana Paula Silva',
        email: 'ANA@MEDICORE.COM',
        documento: '52998224725',
        data_nascimento: '1992-08-15',
        telefone: '11987654321',
        senha_inicial: 'Clinica@2026',
      })
      .subscribe();

    const rpcReq = httpMock.expectOne(`${environment.supabaseUrl}/rest/v1/rpc/cadastrar_paciente`);
    expect(rpcReq.request.method).toBe('POST');
    expect(rpcReq.request.body).toEqual({
      p_nome_completo: 'Ana Paula Silva',
      p_email: 'ana@medicore.com',
      p_documento: '529.982.247-25',
      p_data_nascimento: '1992-08-15',
      p_telefone: '(11) 98765-4321',
      p_senha_inicial: 'Clinica@2026',
    });

    rpcReq.flush({
      id: '66666666-6666-6666-6666-666666666666',
      email: 'ana@medicore.com',
      nome_completo: 'Ana Paula Silva',
      role: 'PACIENTE',
      documento: '529.982.247-25',
      data_nascimento: '1992-08-15',
      telefone: '(11) 98765-4321',
      ativo: true,
      criado_em: '2026-11-26T15:00:00Z',
      atualizado_em: '2026-11-26T15:00:00Z',
    });

    expect(service.pacientes().map((p) => p.nome_completo)).toEqual([
      'Ana Paula Silva',
      'Lucas Mendes',
    ]);
  });

  it('alterna status ativo do paciente via PATCH e atualiza signal', () => {
    service.loadPacientes().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`)
      .flush([mockLucas]);

    service.alternarAtivo(mockLucas).subscribe();

    const patchReq = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis` && r.method === 'PATCH',
    );
    expect(patchReq.request.body).toEqual({ ativo: false });
    patchReq.flush([{ ...mockLucas, ativo: false }]);

    expect(service.pacientes()[0]?.ativo).toBe(false);
    expect(service.pacientesInativos().length).toBe(1);
  });

  it('calcula novosNoMes corretamente e define erro quando loadPacientes falha', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 10, 28, 10, 0, 0));
    TestBed.inject(ClockService).sync(); // Novembro/2026

    try {
      const mesAnterior: Paciente = {
        ...mockLucas,
        id: 'pac-old',
        criado_em: '2026-10-10T10:00:00Z',
      };

      service.loadPacientes().subscribe();
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`)
        .flush([mockLucas, mesAnterior]);

      expect(service.novosNoMes()).toBe(1);

      service.loadPacientes().subscribe({ error: () => undefined });
      httpMock
        .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`)
        .flush({}, { status: 500, statusText: 'Server Error' });

      expect(service.error()).toBe('Não foi possível carregar o cadastro de pacientes.');
      expect(service.isLoading()).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejeita nome curto, e-mail, telefone e senha inválidos ao criar paciente', () => {
    const validBase = {
      nome_completo: 'Ana Paula Silva',
      email: 'ana@medicore.com',
      documento: '52998224725',
      data_nascimento: '1992-08-15',
      telefone: '11987654321',
      senha_inicial: 'Clinica@2026',
    };

    const cases: [Partial<typeof validBase>, string][] = [
      [{ nome_completo: 'Ab' }, 'mínimo 3 caracteres'],
      [{ email: 'invalido' }, 'e-mail válido'],
      [{ telefone: '1199' }, 'telefone válido'],
      [{ senha_inicial: '123' }, 'mínimo 6 caracteres'],
    ];

    for (const [override, expected] of cases) {
      let msg = '';
      service
        .criar({ ...validBase, ...override })
        .subscribe({ error: (err: Error) => (msg = err.message) });
      expect(msg).toContain(expected);
    }

    httpMock.expectNone(`${environment.supabaseUrl}/rest/v1/rpc/cadastrar_paciente`);
  });

  it('valida e atualiza paciente aceitando CPF mascarado e buscando agendamentos por paciente', () => {
    let invalidNameErr = '';
    service
      .atualizar(mockLucas.id, {
        nome_completo: 'Lu',
        documento: '***.482.910-**',
        data_nascimento: '1994-05-18',
        telefone: '(11) 99123-4567',
      })
      .subscribe({ error: (err: Error) => (invalidNameErr = err.message) });
    expect(invalidNameErr).toContain('mínimo 3 caracteres');

    let invalidCpfErr = '';
    service
      .atualizar(mockLucas.id, {
        nome_completo: 'Lucas Mendes',
        documento: '111.111.111-11',
        data_nascimento: '1994-05-18',
        telefone: '(11) 99123-4567',
      })
      .subscribe({ error: (err: Error) => (invalidCpfErr = err.message) });
    expect(invalidCpfErr).toContain('CPF válido');

    let invalidDateErr = '';
    service
      .atualizar(mockLucas.id, {
        nome_completo: 'Lucas Mendes',
        documento: '***.482.910-**',
        data_nascimento: '2099-01-01',
        telefone: '(11) 99123-4567',
      })
      .subscribe({ error: (err: Error) => (invalidDateErr = err.message) });
    expect(invalidDateErr).toContain('data de nascimento');

    let invalidPhoneErr = '';
    service
      .atualizar(mockLucas.id, {
        nome_completo: 'Lucas Mendes',
        documento: '***.482.910-**',
        data_nascimento: '1994-05-18',
        telefone: '123',
      })
      .subscribe({ error: (err: Error) => (invalidPhoneErr = err.message) });
    expect(invalidPhoneErr).toContain('telefone válido');

    service.loadPacientes().subscribe();
    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/perfis`)
      .flush([mockLucas]);

    service
      .atualizar(mockLucas.id, {
        nome_completo: 'Lucas Mendes Atualizado',
        documento: '***.482.910-**',
        data_nascimento: '',
        telefone: '',
      })
      .subscribe();

    const patchReq = httpMock.expectOne(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
        r.method === 'PATCH' &&
        r.params.get('id') === `eq.${mockLucas.id}`,
    );
    expect(patchReq.request.body).toEqual({
      nome_completo: 'Lucas Mendes Atualizado',
      documento: '***.482.910-**',
      data_nascimento: null,
      telefone: null,
    });
    patchReq.flush([{ ...mockLucas, nome_completo: 'Lucas Mendes Atualizado' }]);
    expect(service.pacientes()[0]?.nome_completo).toBe('Lucas Mendes Atualizado');

    let historyCount = 0;
    service.loadAgendamentosDoPaciente(mockLucas.id).subscribe((items) => {
      historyCount = items.length;
    });
    const agReq = httpMock.expectOne(
      (r) =>
        r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` &&
        r.params.get('paciente_id') === `eq.${mockLucas.id}`,
    );
    agReq.flush([]);
    expect(historyCount).toBe(0);
  });
});
