import { TestBed } from '@angular/core/testing';
import { ClockService } from './clock.service';

describe('ClockService', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 11, 1, 9, 0, 0));
  });

  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('inicializa com a data atual e atualiza o signal a cada 30 segundos', () => {
    const service = TestBed.inject(ClockService);
    expect(service.now().getMinutes()).toBe(0);
    expect(service.now().getSeconds()).toBe(0);

    vi.advanceTimersByTime(30_000);
    expect(service.now().getSeconds()).toBe(30);

    vi.advanceTimersByTime(30_000);
    expect(service.now().getMinutes()).toBe(1);
    expect(service.now().getSeconds()).toBe(0);
  });

  it('sincroniza imediatamente via sync() e ao retornar a aba para estado visible', () => {
    const service = TestBed.inject(ClockService);
    expect(service.now().getHours()).toBe(9);
    expect(service.now().getMinutes()).toBe(0);

    vi.setSystemTime(new Date(2026, 11, 1, 10, 15, 0));
    service.sync();
    expect(service.now().getHours()).toBe(10);
    expect(service.now().getMinutes()).toBe(15);

    const visibilitySpy = vi.spyOn(document, 'visibilityState', 'get');

    visibilitySpy.mockReturnValue('hidden');
    vi.setSystemTime(new Date(2026, 11, 1, 11, 0, 0));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.now().getHours()).toBe(10);

    visibilitySpy.mockReturnValue('visible');
    vi.setSystemTime(new Date(2026, 11, 1, 14, 30, 0));
    document.dispatchEvent(new Event('visibilitychange'));
    expect(service.now().getHours()).toBe(14);
    expect(service.now().getMinutes()).toBe(30);

    visibilitySpy.mockRestore();
  });

  it('encerra o intervalo e remove o listener de visibilidade ao destruir o injector', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearInterval');
    const removeListenerSpy = vi.spyOn(document, 'removeEventListener');
    TestBed.inject(ClockService);

    TestBed.resetTestingModule();
    expect(clearSpy).toHaveBeenCalledTimes(1);
    expect(removeListenerSpy).toHaveBeenCalledWith('visibilitychange', expect.any(Function));
  });
});
