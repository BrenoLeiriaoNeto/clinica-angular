import { Component, inject } from '@angular/core';
import { AuthService } from '../../../../core/auth/auth.service';
import { RecepcaoDashboard } from '../../components/recepcao-dashboard/recepcao-dashboard';
import { MedicoDashboard } from '../../components/medico-dashboard/medico-dashboard';

@Component({
  selector: 'app-dashboard-page',
  imports: [RecepcaoDashboard, MedicoDashboard],
  template: `
    @switch (currentRole()) {
      @case ('RECEPCIONISTA') {
        <app-recepcao-dashboard />
      }
      @case ('MEDICO') {
        <app-medico-dashboard />
      }
    }
  `,
})
export class DashboardPage {
  private readonly authService = inject(AuthService);

  protected readonly currentRole = this.authService.currentRole;
}
