import { DestroyRef, Signal, effect, inject } from '@angular/core';

/**
 * Keeps the screen from dimming and locking while `wanted` is true and the page is showing
 * (Screen Wake Lock API). The browser drops the lock whenever the page is hidden, so it's taken
 * again when the page comes back; it's let go when `wanted` turns false or the component goes.
 * Call it in an injection context, e.g. a component's field. Returns whether this browser can
 * keep the screen on at all, so a control for it can be left out where it can't.
 */
export function keepScreenOn(wanted: Signal<boolean>): boolean {
  const wakeLock = typeof navigator !== 'undefined' ? navigator.wakeLock : undefined;
  if (!wakeLock) return false;

  let sentinel: WakeLockSentinel | null = null;
  let pending = false;
  let destroyed = false;
  const shouldHold = () => wanted() && !destroyed && document.visibilityState === 'visible';

  const release = () => {
    sentinel?.release().catch(() => undefined);
    sentinel = null;
  };

  const sync = async () => {
    if (!shouldHold()) {
      release();
      return;
    }
    if (sentinel || pending) return;
    pending = true;
    try {
      const lock = await wakeLock.request('screen');
      // Turned off, or left, while asking
      if (!shouldHold()) {
        lock.release().catch(() => undefined);
        return;
      }
      sentinel = lock;
      lock.addEventListener('release', () => {
        if (sentinel === lock) sentinel = null;
      });
    } catch {
      // Refused, e.g. on low battery: the screen just behaves as usual
    } finally {
      pending = false;
    }
  };

  const onVisibility = () => void sync();
  document.addEventListener('visibilitychange', onVisibility);
  effect(() => {
    wanted();
    void sync();
  });
  inject(DestroyRef).onDestroy(() => {
    destroyed = true;
    document.removeEventListener('visibilitychange', onVisibility);
    release();
  });
  return true;
}
