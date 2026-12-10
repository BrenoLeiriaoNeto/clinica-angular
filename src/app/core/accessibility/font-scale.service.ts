import { computed, DOCUMENT, inject, Service, signal } from '@angular/core';

export const FONT_SCALE_STEPS = [90, 100, 110, 125] as const;
export type FontScalePercentage = (typeof FONT_SCALE_STEPS)[number];

const DEFAULT_FONT_SCALE: FontScalePercentage = 100;
const MIN_FONT_SCALE: FontScalePercentage = 90;
const MAX_FONT_SCALE: FontScalePercentage = 125;
const STORAGE_KEY = 'medicore_font_scale';
const CSS_VAR = '--app-font-scale';

function isValidFontScale(value: number): value is FontScalePercentage {
  return (FONT_SCALE_STEPS as readonly number[]).includes(value);
}

@Service()
export class FontScaleService {
  private readonly document = inject(DOCUMENT);

  private readonly _scale = signal<FontScalePercentage>(this.readInitialScale());

  readonly scale = this._scale.asReadonly();
  readonly label = computed(() => `${this._scale()}%`);
  readonly isDefault = computed(() => this._scale() === DEFAULT_FONT_SCALE);
  readonly canDecrease = computed(() => this._scale() > MIN_FONT_SCALE);
  readonly canIncrease = computed(() => this._scale() < MAX_FONT_SCALE);

  constructor() {
    this.applyToDocument(this._scale());
  }

  increase(): void {
    const idx = FONT_SCALE_STEPS.indexOf(this._scale());
    const next = FONT_SCALE_STEPS[idx + 1];

    if (next !== undefined) this.setScale(next);
  }

  decrease(): void {
    const idx = FONT_SCALE_STEPS.indexOf(this._scale());
    const prev = FONT_SCALE_STEPS[idx - 1];

    if (prev !== undefined) this.setScale(prev);
  }

  reset(): void {
    this.setScale(DEFAULT_FONT_SCALE);
  }

  private setScale(next: FontScalePercentage): void {
    if (this._scale() === next) return;
    this._scale.set(next);
    this.applyToDocument(next);
    this.persistScale(next);
  }

  private readInitialScale(): FontScalePercentage {
    try {
      const raw = globalThis.localStorage?.getItem(STORAGE_KEY);
      if (raw === null || raw === undefined) return DEFAULT_FONT_SCALE;

      const parsed = Number(raw);
      return isValidFontScale(parsed) ? parsed : DEFAULT_FONT_SCALE;
    } catch {
      return DEFAULT_FONT_SCALE;
    }
  }

  private applyToDocument(scale: FontScalePercentage): void {
    const root = this.document.documentElement;
    if (scale === DEFAULT_FONT_SCALE) {
      root.style.removeProperty(CSS_VAR);
    } else {
      root.style.setProperty(CSS_VAR, String(scale / 100));
    }
  }

  private persistScale(scale: FontScalePercentage): void {
    try {
      if (scale === DEFAULT_FONT_SCALE) {
        globalThis.localStorage?.removeItem(STORAGE_KEY);
      } else {
        globalThis.localStorage?.setItem(STORAGE_KEY, String(scale));
      }
    } catch {
      // Ignora falhas de armazenamento em modo privado/restrito
    }
  }
}
