import {
  ApplicationConfig,
  inject,
  LOCALE_ID,
  provideAppInitializer,
  provideBrowserGlobalErrorListeners,
} from '@angular/core';
import { provideRouter, withComponentInputBinding } from '@angular/router';
import { routes } from './app.routes';
import { provideOptimus } from '@openng/optimus-ui/config';
import Aura from '@openng/optimus-ui-themes/aura';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { supabaseInterceptor } from './core/http/supabase.interceptor';
import { ThemeService } from './core/theme/theme.service';
import { ConfirmationService, MessageService } from '@openng/optimus-ui/api';
import { registerLocaleData } from '@angular/common';
import localePt from '@angular/common/locales/pt';
import { FontScaleService } from './core/accessibility/font-scale.service';

registerLocaleData(localePt);

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideRouter(routes, withComponentInputBinding()),
    provideHttpClient(withInterceptors([supabaseInterceptor])),
    provideAppInitializer(() => {
      inject(ThemeService);
      inject(FontScaleService);
    }),
    MessageService,
    ConfirmationService,
    provideOptimus({
      theme: {
        preset: Aura,
        options: {
          darkModeSelector: '.app-dark',
        },
      },
      ripple: true,
    }),
    { provide: LOCALE_ID, useValue: 'pt-BR' },
  ],
};
