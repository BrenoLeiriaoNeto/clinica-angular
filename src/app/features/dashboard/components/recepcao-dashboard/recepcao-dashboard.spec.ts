import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MessageService } from '@openng/optimus-ui/api';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { RecepcaoDashboard } from './recepcao-dashboard';

describe('RecepcaoDashboard', () => {
  let fixture: ComponentFixture<RecepcaoDashboard>;
  let httpMock: HttpTestingController;

  const mockRecepcionista: UserProfile = {
    id: '11111111-1111-1111-1111-111111111111',
    email: 'recepcao@medicore.com',
    fullName: 'Camila Andrade',
    role: 'RECEPCIONISTA',
  };

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockRecepcionista);

    await TestBed.configureTestingModule({
      imports: [RecepcaoDashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(RecepcaoDashboard);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create and load doctors, appointments, and patients on init', () => {
    fixture.detectChanges();

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.MEDICO',
      )
      .flush([]);

    httpMock
      .expectOne((r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos`)
      .flush([]);

    httpMock
      .expectOne(
        (r) =>
          r.url === `${environment.supabaseUrl}/rest/v1/perfis` &&
          r.params.get('role') === 'eq.PACIENTE',
      )
      .flush([]);

    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Camila');
  });
});
