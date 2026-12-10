import { ComponentFixture, TestBed } from '@angular/core/testing';
import { FontScaleControls } from './font-scale-controls';
import { FontScaleService } from '../../../core/acessibility/font-scale.service';

describe('FontScaleControls', () => {
  let fixture: ComponentFixture<FontScaleControls>;
  let service: FontScaleService;

  beforeEach(async () => {
    localStorage.removeItem('medicore_font_scale');
    document.documentElement.style.removeProperty('font-size');

    await TestBed.configureTestingModule({
      imports: [FontScaleControls],
    }).compileComponents();

    service = TestBed.inject(FontScaleService);
    fixture = TestBed.createComponent(FontScaleControls);
    fixture.detectChanges();
  });

  afterEach(() => {
    localStorage.removeItem('medicore_font_scale');
    document.documentElement.style.removeProperty('font-size');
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
});
