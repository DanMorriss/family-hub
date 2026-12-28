import { Injector, afterNextRender, inject, signal } from '@angular/core';

/**
 * Text for a page's polite live region, and a way to say something there. The region is cleared
 * first and set after the next render, so the same message twice is read out twice. Call it in
 * a component's field initialisers, as it uses inject().
 */
export function liveMessage() {
  const injector = inject(Injector);
  const text = signal('');
  return {
    text: text.asReadonly(),
    say(message: string): void {
      text.set('');
      afterNextRender(() => text.set(message), { injector });
    },
    /** For when what was said no longer holds, and focus says what does. */
    clear: () => text.set(''),
  };
}
