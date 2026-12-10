import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FontScaleService } from './font-scale.service';

describe('FontScaleService', () => {
  const STORAGE_KEY = 'medicore_font_scale';
  const CSS_VAR = '--app-font-scale';

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.style.removeProperty(CSS_VAR);
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.style.removeProperty(CSS_VAR);
  });

  it('inicia em 100% sem variável inline quando não há preferência salva', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    expect(service.scale()).toBe(100);
    expect(service.isDefault()).toBe(true);
    expect(service.canDecrease()).toBe(true);
    expect(service.canIncrease()).toBe(true);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('');
  });

  it('restaura preferência válida do localStorage e ignora valores inválidos', () => {
    localStorage.setItem(STORAGE_KEY, '125');
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    expect(service.scale()).toBe(125);
    expect(service.canIncrease()).toBe(false);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('1.25');

    TestBed.resetTestingModule();
    localStorage.setItem(STORAGE_KEY, '999');
    doc.documentElement.style.removeProperty(CSS_VAR);

    TestBed.configureTestingModule({});
    const fallbackService = TestBed.inject(FontScaleService);
    expect(fallbackService.scale()).toBe(100);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('');
  });

  it('percorre os degraus respeitando limites mínimo/máximo e limpa no reset()', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    service.increase();
    expect(service.scale()).toBe(110);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('1.1');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('110');

    service.increase();
    expect(service.scale()).toBe(125);
    expect(service.canIncrease()).toBe(false);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('1.25');

    service.increase();
    expect(service.scale()).toBe(125);

    service.decrease();
    service.decrease();
    service.decrease();
    expect(service.scale()).toBe(90);
    expect(service.canDecrease()).toBe(false);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('0.9');

    service.decrease();
    expect(service.scale()).toBe(90);

    service.reset();
    expect(service.scale()).toBe(100);
    expect(service.isDefault()).toBe(true);
    expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('trata falhas de localStorage sem lançar erro, atualiza label e ignora reset redundante', () => {
    const getSpy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });
    const setSpy = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('QuotaExceededError');
    });
    const removeSpy = vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('SecurityError');
    });

    try {
      TestBed.configureTestingModule({});
      const service = TestBed.inject(FontScaleService);
      const doc = TestBed.inject(DOCUMENT);

      expect(service.scale()).toBe(100);
      expect(service.label()).toBe('100%');

      // reset() no padrão 100% não dispara escrita no storage
      service.reset();
      expect(removeSpy).not.toHaveBeenCalled();

      // increase() ainda aplica a variável CSS mesmo se setItem falhar
      expect(() => service.increase()).not.toThrow();
      expect(service.label()).toBe('110%');
      expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('1.1');

      // reset() ainda remove a variável CSS mesmo se removeItem falhar
      expect(() => service.reset()).not.toThrow();
      expect(service.label()).toBe('100%');
      expect(doc.documentElement.style.getPropertyValue(CSS_VAR)).toBe('');
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
      removeSpy.mockRestore();
    }
  });
});
