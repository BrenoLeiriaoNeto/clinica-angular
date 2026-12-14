import { Component, computed, inject } from '@angular/core';
import { AuthService } from '../../auth/auth.service';
import { ThemeService } from '../../theme/theme.service';
import { RouterOutlet, RouterLink, RouterLinkActive, Router } from '@angular/router';
import { Button } from '@openng/optimus-ui/button';
import { Toast } from '@openng/optimus-ui/toast';
import { PortalPacienteService } from '../../../features/portal-paciente/services/portal-paciente.service';
import { AnamneseService } from '../../../features/consultas/services/anamnese.service';
import { FontScaleControls } from '../../../shared/components/font-scale-controls/font-scale-controls';
import { Tooltip } from '@openng/optimus-ui/tooltip';

interface PatientNavItem {
  label: string;
  route: string;
  icon: string;
}

@Component({
  selector: 'app-patient-layout',
  templateUrl: './patient-layout.html',
  styleUrl: './patient-layout.scss',
  imports: [RouterOutlet, RouterLink, RouterLinkActive, Button, Toast, FontScaleControls, Tooltip],
})
export class PatientLayout {
  private readonly router = inject(Router);
  protected readonly authService = inject(AuthService);
  protected readonly themeService = inject(ThemeService);
  protected readonly portalService = inject(PortalPacienteService);
  protected readonly anamneseService = inject(AnamneseService);

  protected readonly navItems: readonly PatientNavItem[] = [
    { label: 'Início', route: '/meu-portal', icon: 'pi pi-home' },
    { label: 'Minhas Consultas', route: '/minhas-consultas', icon: 'pi pi-calendar' },
    { label: 'Receituários', route: '/meus-receituarios', icon: 'pi pi-file-edit' },
  ];

  protected readonly firstName = computed(() => {
    const full = this.authService.currentUser()?.fullName?.trim();
    if (!full) return 'Paciente';

    return full.split(/\s+/)[0] ?? 'Paciente';
  });

  protected readonly userInitials = computed(() => {
    const full = this.authService.currentUser()?.fullName?.trim();
    if (!full) return 'P';

    const parts = full.split(/\s+/);
    const first = parts[0]?.[0] ?? 'P';
    const last = parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '';

    return `${first}${last}`.toUpperCase();
  });

  protected onToggleTheme(event: MouseEvent): void {
    this.themeService.toggleTheme(event);
  }

  protected onLogout(): void {
    this.portalService.clear();
    this.anamneseService.clear();
    this.authService.logout();
    void this.router.navigateByUrl('/login');
  }
}
