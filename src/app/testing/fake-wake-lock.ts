/** Stands in for the Screen Wake Lock API, which a test can't see working. */
export class FakeWakeLock {
  readonly held: FakeSentinel[] = [];
  requests = 0;

  async request(): Promise<FakeSentinel> {
    this.requests++;
    const sentinel = new FakeSentinel();
    this.held.push(sentinel);
    return sentinel;
  }

  get holding(): boolean {
    return this.held.some((s) => !s.released);
  }
}

class FakeSentinel extends EventTarget {
  released = false;

  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

/** Puts a fake in place of navigator.wakeLock, or takes it away to be a browser without one. */
export function fakeWakeLock(supported = true): FakeWakeLock | undefined {
  const wakeLock = supported ? new FakeWakeLock() : undefined;
  Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true });
  return wakeLock;
}

/** Shows or hides the page, as switching apps or tabs does. */
export function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

/** Puts the real navigator.wakeLock and document.visibilityState back. */
export function restoreWakeLock(): void {
  Reflect.deleteProperty(navigator, 'wakeLock');
  Reflect.deleteProperty(document, 'visibilityState');
}
