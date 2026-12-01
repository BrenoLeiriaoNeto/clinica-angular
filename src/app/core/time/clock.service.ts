import { DestroyRef, inject, Service, signal } from '@angular/core';

@Service()
export class ClockService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly _now = signal(new Date());

  readonly now = this._now.asReadonly();

  constructor() {
    const intervalId = setInterval(() => {
      this._now.set(new Date());
    }, 30_000);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        this.sync();
      }
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }

    this.destroyRef.onDestroy(() => {
      clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    });
  }

  sync(): void {
    this._now.set(new Date());
  }
}
