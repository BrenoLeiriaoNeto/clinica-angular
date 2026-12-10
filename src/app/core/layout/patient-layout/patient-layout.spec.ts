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
  let portalClearSpy: ReturnType<typeof vi.fn>;
  let anamneseClearSpy: ReturnType<typeof vi.fn>;
  let userSignal: ReturnType<typeof signal<UserProfile | null>>;
  let isDarkSignal: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    logoutSpy = vi.fn();
    toggleThemeSpy = vi.fn();
    portalClearSpy = vi.fn();
    anamneseClearSpy = vi.fn();
    userSignal = signal<UserProfile | null>({
      id: 'pac-1',
      email: 'paciente@medicore.com',
      fullName: 'Lucas Mendes',
      role: 'PACIENTE',
    });
    isDarkSignal = signal(false);

    await TestBed.configureTestingModule({
      imports: [PatientLayout],
      providers: [
        provideRouter([]),
        MessageService,
        {
          provide: AuthService,
          useValue: {
            currentUser: userSignal.asReadonly(),
            logout: logoutSpy,
          },
        },
        {
          provide: ThemeService,
          useValue: {
            isDark: isDarkSignal.asReadonly(),
            toggleTheme: toggleThemeSpy,
          },
        },
        {
          provide: PortalPacienteService,
          useValue: {
            clear: portalClearSpy,
          },
        },
        {
          provide: AnamneseService,
          useValue: {
            clear: anamneseClearSpy,
          },
        },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(PatientLayout);
    fixture.detectChanges();
  });

  it('renderiza os 3 links do portal, nome/iniciais do paciente e limpa caches ao acionar logout', () => {
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('Portal do Paciente');
    expect(el.textContent).toContain('Início');
    expect(el.textContent).toContain('Minhas Consultas');
    expect(el.textContent).toContain('Receituários');
    expect(el.textContent).toContain('Lucas');
    expect(el.textContent).toContain('LM');

    const router = TestBed.inject(Router);
    const navigateSpy = vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    const logoutBtn = Array.from(el.querySelectorAll<HTMLButtonElement>('button')).find((b) =>
      b.textContent?.includes('Sair'),
    );

    expect(logoutBtn).toBeTruthy();
    logoutBtn!.click();
    expect(portalClearSpy).toHaveBeenCalledTimes(1);
    expect(anamneseClearSpy).toHaveBeenCalledTimes(1);
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(navigateSpy).toHaveBeenCalledWith('/login');
  });

  it('alterna tema com aria-label acessível e trata iniciais para nome simples, composto ou ausente', () => {
    const el = fixture.nativeElement as HTMLElement;
    const themeBtn = el.querySelector<HTMLButtonElement>('button[aria-label="Ativar tema escuro"]');
    expect(themeBtn).toBeTruthy();
    themeBtn!.click();
    expect(toggleThemeSpy).toHaveBeenCalledTimes(1);

    isDarkSignal.set(true);
    userSignal.set({
      id: 'pac-2',
      email: 'ana@medicore.com',
      fullName: 'Ana',
      role: 'PACIENTE',
    });
    fixture.detectChanges();

    expect(el.querySelector('button[aria-label="Ativar tema claro"]')).toBeTruthy();
    expect(el.querySelector('.patient-user__avatar')?.textContent?.trim()).toBe('A');
    expect(el.querySelector('.patient-user__name')?.textContent?.trim()).toBe('Ana');

    userSignal.set(null);
    fixture.detectChanges();
    expect(el.querySelector('.patient-user__avatar')?.textContent?.trim()).toBe('P');
    expect(el.querySelector('.patient-user__name')?.textContent?.trim()).toBe('Paciente');
  });

  it('renderiza e aciona os controles de escala de fonte no cabeçalho do portal do paciente', () => {
    localStorage.removeItem('medicore_font_scale');
    document.documentElement.style.removeProperty('--app-font-scale');

    try {
      const el = fixture.nativeElement as HTMLElement;
      const decBtn = el.querySelector<HTMLButtonElement>(
        '.patient-actions button[aria-label="Diminuir tamanho da fonte"]',
      );
      const resetBtn = el.querySelector<HTMLButtonElement>(
        '.patient-actions .font-scale__btn--value',
      );
      expect(decBtn).toBeTruthy();
      expect(resetBtn).toBeTruthy();

      decBtn!.click();
      fixture.detectChanges();
      expect(document.documentElement.style.getPropertyValue('--app-font-scale')).toBe('0.9');
      expect(resetBtn!.textContent?.trim()).toBe('90%');

      resetBtn!.click();
      fixture.detectChanges();
      expect(document.documentElement.style.getPropertyValue('--app-font-scale')).toBe('');
    } finally {
      localStorage.removeItem('medicore_font_scale');
      document.documentElement.style.removeProperty('--app-font-scale');
    }
  });
});
