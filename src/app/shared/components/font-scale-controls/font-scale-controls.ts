import { Component, computed, inject } from '@angular/core';
import { FontScaleService } from '../../../core/accessibility/font-scale.service';

@Component({
  selector: 'app-font-scale-controls',
  templateUrl: './font-scale-controls.html',
  styleUrl: './font-scale-controls.scss',
})
export class FontScaleControls {
  protected readonly fontScale = inject(FontScaleService);

  protected readonly resetAriaLabel = computed(() =>
    this.fontScale.isDefault()
      ? 'Tamanho da fonte no padrão 100%'
      : `Tamanho da fonte em ${this.fontScale.label()}. Restaurar para o padrão 100%`,
  );
}
