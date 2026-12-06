import { DestroyRef, Signal, inject, signal } from '@angular/core';

/** Phone width, where the tab bar, sheets and one-day planner take over (styles.css agrees). */
export const PHONE = '(max-width: 639.98px)';
export const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

/** Whether a media query matches, kept up to date. Call it in an injection context. */
export function mediaQuery(query: string): Signal<boolean> {
  const list = matchMedia(query);
  const matches = signal(list.matches);
  const update = (event: MediaQueryListEvent) => matches.set(event.matches);
  list.addEventListener('change', update);
  inject(DestroyRef).onDestroy(() => list.removeEventListener('change', update));
  return matches.asReadonly();
}
