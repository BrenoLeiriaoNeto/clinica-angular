import { DOCUMENT } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { FontScaleService } from './font-scale.service';

describe('FontScaleService', () => {
  const STORAGE_KEY = 'medicore_font_scale';

  beforeEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.style.removeProperty('font-size');
  });

  afterEach(() => {
    localStorage.removeItem(STORAGE_KEY);
    document.documentElement.style.removeProperty('font-size');
  });

  it('inicia em 100% sem estilo inline quando não há preferência salva', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    expect(service.scale()).toBe(100);
    expect(service.isDefault()).toBe(true);
    expect(service.canDecrease()).toBe(true);
    expect(service.canIncrease()).toBe(true);
    expect(doc.documentElement.style.fontSize).toBe('');
  });

  it('restaura preferência válida do localStorage e ignora valores inválidos', () => {
    localStorage.setItem(STORAGE_KEY, '125');
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    expect(service.scale()).toBe(125);
    expect(service.canIncrease()).toBe(false);
    expect(doc.documentElement.style.fontSize).toBe('125%');

    TestBed.resetTestingModule();
    localStorage.setItem(STORAGE_KEY, '999');
    doc.documentElement.style.removeProperty('font-size');

    TestBed.configureTestingModule({});
    const fallbackService = TestBed.inject(FontScaleService);
    expect(fallbackService.scale()).toBe(100);
    expect(doc.documentElement.style.fontSize).toBe('');
  });

  it('percorre os degraus respeitando limites mínimo/máximo e limpa no reset()', () => {
    TestBed.configureTestingModule({});
    const service = TestBed.inject(FontScaleService);
    const doc = TestBed.inject(DOCUMENT);

    service.increase();
    expect(service.scale()).toBe(110);
    expect(doc.documentElement.style.fontSize).toBe('110%');
    expect(localStorage.getItem(STORAGE_KEY)).toBe('110');

    service.increase();
    expect(service.scale()).toBe(125);
    expect(service.canIncrease()).toBe(false);

    service.increase();
    expect(service.scale()).toBe(125);

    service.decrease();
    service.decrease();
    service.decrease();
    expect(service.scale()).toBe(90);
    expect(service.canDecrease()).toBe(false);
    expect(doc.documentElement.style.fontSize).toBe('90%');

    service.decrease();
    expect(service.scale()).toBe(90);

    service.reset();
    expect(service.scale()).toBe(100);
    expect(service.isDefault()).toBe(true);
    expect(doc.documentElement.style.fontSize).toBe('');
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});
