import { DOCUMENT, inject } from '@angular/core';
import { ActivatedRouteSnapshot, ViewTransitionInfo } from '@angular/router';
import { SECTIONS, sectionAt, sectionPagesAt } from './sections';

/** How a page takes over from another; the motion of each is in styles/page-transitions.css. */
export type PageTransition = 'fade' | 'push' | 'back';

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
  const [old, next] = [pathOf(from), pathOf(to)];
  const type = pageTransition(old, next);
  // Browsers with view transitions but not types yet just fade
  const types = transition.types as ViewTransitionTypeSet | undefined;
  if (!type) transition.skipTransition();
  else types?.add(type);
  // Between Planner and Recipes, their tabs stay put as the pages change under them
  const tabs = sectionPagesAt(SECTIONS, old);
  if (tabs && tabs === sectionPagesAt(SECTIONS, next)) types?.add('section-tabs');

  // Nothing can be tapped while the browser shows its pictures of the pages, so a touch ends the
  // change there and then, in time for the tap to land
  const doc = inject(DOCUMENT);
  const skip = () => transition.skipTransition();
  const stop = () => doc.removeEventListener('pointerdown', skip);
  doc.addEventListener('pointerdown', skip);
  transition.finished.then(stop, stop);
}

const depth = (path: string) => path.split('/').length;

const pathOf = (root: ActivatedRouteSnapshot) =>
  `/${(root.firstChild?.url ?? []).map((segment) => segment.path).join('/')}`;
