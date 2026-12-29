import { DOCUMENT, inject } from '@angular/core';
import { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';
import { SECTIONS, sectionAt } from './sections';

/**
 * How a page takes over from another; the motion of each is in styles/page-transitions.css.
 * 'swiped' is going back when a finger has moved the page off already (shared/swipe-back.ts).
 */
export type PageTransition = 'fade' | 'push' | 'back' | 'swiped';

/**
 * Going further into a section (its list to a recipe, then to cooking it) pushes the page on from
 * the right, and coming back out slides it off again. Any other change of page fades.
 * Undefined when it's the same page, with another ?query or #fragment: nothing should move.
 */
export function pageTransition(from: string, to: string): PageTransition | undefined {
  if (from === to) return undefined;
  const section = sectionAt(SECTIONS, from);
  const further = depth(to) - depth(from);
  if (!section || section !== sectionAt(SECTIONS, to) || !further) return 'fade';
  return further > 0 ? 'push' : 'back';
}

/** Tells the stylesheet which it is, as the browser starts a view transition for the router. */
export function markPageTransition({ transition, from, to }: ViewTransitionInfo): void {
  const doc = inject(DOCUMENT);
  // The old page is still there at this point
  const type = doc.querySelector('.swiped-away')
    ? 'swiped'
    : pageTransition(pathOf(from), pathOf(to));
  if (!type) transition.skipTransition();
  // Browsers with view transitions but not types yet just fade
  else (transition.types as ViewTransitionTypeSet | undefined)?.add(type);

  // Nothing can be tapped while the browser shows its pictures of the pages, so a touch ends the
  // change there and then, in time for the tap to land
  const skip = () => transition.skipTransition();
  const stop = () => doc.removeEventListener('pointerdown', skip);
  doc.addEventListener('pointerdown', skip);
  transition.finished.then(stop, stop);
}

const depth = (path: string) => path.split('/').length;

const pathOf = (root: ActivatedRouteSnapshot) =>
  `/${(root.firstChild?.url ?? []).map((segment) => segment.path).join('/')}`;
