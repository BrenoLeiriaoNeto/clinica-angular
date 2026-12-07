import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { UserProfile } from '../../models/auth.model';
import { ThemeService } from '../../theme/theme.service';
import { PatientLayout } from './patient-layout';
import { MessageService } from '@openng/optimus-ui/api';
import { PortalPacienteService } from '../../../features/portal-paciente/services/portal-paciente.service';
import { AnamneseService } from '../../../features/consultas/services/anamnese.service';

describe('PatientLayout', () => {
  let fixture: ComponentFixture<PatientLayout>;
  let logoutSpy: ReturnType<typeof vi.fn>;
  let toggleThemeSpy: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    logoutSpy = vi.fn();
    toggleThemeSpy = vi.fn();
    const user = signal<UserProfile | null>({
      id: 'pac-1',
      email: 'paciente@medicore.com',
      fullName: 'Lucas Mendes',
      role: 'PACIENTE',
    });

    await TestBed.configureTestingModule({
      imports: [PatientLayout],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: user.asReadonly(),
            logout: logoutSpy,
          },
        },
        {
          provide: ThemeService,
          useValue: {
            isDark: signal(false).asReadonly(),
            toggleTheme: toggleThemeSpy,
          },
        },
        {
          provide: PortalPacienteService,
          useValue: {
            clear: vi.fn(),
          },
        },
        {
          provide: AnamneseService,
          useValue: {
            clear: vi.fn(),
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PatientLayout);
    fixture.detectChanges();
  });

  it('renderiza os 3 links do portal, nome/iniciais do paciente e aciona logout', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Portal do Paciente');
    expect(el.textContent).toContain('Início');
    expect(el.textContent).toContain('Minhas Consultas');
    expect(el.textContent).toContain('Receituários');
    expect(el.textContent).toContain('Lucas');
    expect(el.textContent).toContain('LM');

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const logoutBtn = Array.from(el.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sair'),
    );

    expect(logoutBtn).toBeTruthy();
    logoutBtn!.click();
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith('/login');
  });
});
