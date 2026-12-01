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

  it('encerra o intervalo ao destruir o injector sem vazar timers', () => {
    const clearSpy = vi.spyOn(globalThis, 'clearInterval');
    TestBed.inject(ClockService);

    TestBed.resetTestingModule();
    expect(clearSpy).toHaveBeenCalledTimes(1);
  });
});
