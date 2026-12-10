import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FontScaleControls } from './font-scale-controls';
import { FontScaleService } from '../../../core/accessibility/font-scale.service';

describe('FontScaleControls', () => {
  let fixture: ComponentFixture<FontScaleControls>;
  let service: FontScaleService;

  beforeEach(async () => {
    localStorage.removeItem('medicore_font_scale');
    document.documentElement.style.removeProperty('--app-font-scale');

    await TestBed.configureTestingModule({
      imports: [FontScaleControls],
    }).compileComponents();

    service = TestBed.inject(FontScaleService);
    fixture = TestBed.createComponent(FontScaleControls);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.removeItem('medicore_font_scale');
    document.documentElement.style.removeProperty('--app-font-scale');
  });

  it('aumenta, diminui e restaura o tamanho da fonte via cliques nos botões', () => {
    const el: HTMLElement = fixture.nativeElement;
    const decBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Diminuir tamanho da fonte"]',
    )!;
    const incBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Aumentar tamanho da fonte"]',
    )!;
    const resetBtn = el.querySelector<HTMLButtonElement>('.font-scale__btn--value')!;

    expect(resetBtn.disabled).toBe(true);
    expect(resetBtn.textContent?.trim()).toBe('100%');

    incBtn.click();
    fixture.detectChanges();
    expect(service.scale()).toBe(110);
    expect(resetBtn.disabled).toBe(false);
    expect(resetBtn.textContent?.trim()).toBe('110%');

    incBtn.click();
    fixture.detectChanges();
    expect(service.scale()).toBe(125);
    expect(incBtn.disabled).toBe(true);

    resetBtn.click();
    fixture.detectChanges();
    expect(service.scale()).toBe(100);
    expect(resetBtn.disabled).toBe(true);

    decBtn.click();
    fixture.detectChanges();
    expect(service.scale()).toBe(90);
    expect(decBtn.disabled).toBe(true);
  });

  it('expõe atributos ARIA, title dinâmico e região live-polite atualizada para leitores de tela', () => {
    const el: HTMLElement = fixture.nativeElement;
    const group = el.querySelector<HTMLElement>('[role="group"]');
    const resetBtn = el.querySelector<HTMLButtonElement>('.font-scale__btn--value')!;
    const incBtn = el.querySelector<HTMLButtonElement>(
      'button[aria-label="Aumentar tamanho da fonte"]',
    )!;
    const liveRegion = el.querySelector<HTMLElement>('[aria-live="polite"]');

    expect(group?.getAttribute('aria-label')).toBe('Controle de tamanho da fonte');
    expect(resetBtn.getAttribute('aria-label')).toBe('Tamanho da fonte no padrão 100%');
    expect(resetBtn.getAttribute('title')).toBe('Tamanho da fonte no padrão 100%');
    expect(liveRegion?.getAttribute('aria-atomic')).toBe('true');
    expect(liveRegion?.textContent?.trim()).toBe('Tamanho da fonte: 100%');

    incBtn.click();
    fixture.detectChanges();

    expect(resetBtn.getAttribute('aria-label')).toBe(
      'Tamanho da fonte em 110%. Restaurar para o padrão 100%',
    );
    expect(resetBtn.getAttribute('title')).toBe(
      'Tamanho da fonte em 110%. Restaurar para o padrão 100%',
    );
    expect(liveRegion?.textContent?.trim()).toBe('Tamanho da fonte: 110%');
  });
});
