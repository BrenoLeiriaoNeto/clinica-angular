import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { environment } from '../../../../../environments/environment';
import { AuthService } from '../../../../core/auth/auth.service';
import { UserProfile } from '../../../../core/models/auth.model';
import { MedicoDashboard } from './medico-dashboard';

describe('MedicoDashboard', () => {
  let fixture: ComponentFixture<MedicoDashboard>;
  let httpMock: HttpTestingController;

  const mockMedico: UserProfile = {
    id: '22222222-2222-2222-2222-222222222222',
    email: 'medico@medicore.com',
    fullName: 'Dr. Henrique Vasconcelos',
    role: 'MEDICO',
  };

  beforeEach(async () => {
    const userSignal = signal<UserProfile | null>(mockMedico);

    await TestBed.configureTestingModule({
      imports: [MedicoDashboard],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(MedicoDashboard);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should create and load appointments on init', () => {
    fixture.detectChanges();

    const req = httpMock.expectOne(
      (r) => r.url === `${environment.supabaseUrl}/rest/v1/agendamentos` && r.method === 'GET',
    );
    req.flush([]);
    fixture.detectChanges();

    expect(fixture.componentInstance).toBeTruthy();
    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Dr. Henrique');
  });
});
