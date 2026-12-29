import { Injector, afterNextRender, inject } from '@angular/core';

/**
 * Moves focus to the page's heading, so keyboard and screen reader users know where they are
 * when the page changes or what they were on disappears.
 */
export function focusPageHeading(doc: Document): void {
  const heading = doc.querySelector<HTMLElement>('main h1');
  if (!heading) return;
  heading.tabIndex = -1;
  heading.focus();
}

/**
 * After a sheet closes: focus goes to the element with this id, which what was changed may have
 * moved, or the page's heading if it has gone. Left alone if something, such as Undo or the
 * button that opened the sheet, has it already. Call it once the page has rendered.
 */
export function returnFocus(doc: Document, id: string): void {
  const active = doc.activeElement;
  // What had it in a sheet that's closed keeps it for a moment, though it can't be used
  const closed = active?.closest('[inert], dialog:not([open])');
  if (active && active !== doc.body && !closed) return;
  const own = doc.getElementById(id);
  if (own) own.focus();
  else focusPageHeading(doc);
}

/**
 * A way to focus something about to appear: the first of the selectors, inside `root`, that's
 * there once the page has rendered. Call it in a component's field initialisers, as it uses
 * inject().
 */
export function focusAfterRender() {
  const injector = inject(Injector);
  return (root: ParentNode, ...selectors: string[]): void => {
    afterNextRender(
      () => {
        for (const selector of selectors) {
          const found = root.querySelector<HTMLElement>(selector);
          if (found) return found.focus();
        }
      },
      { injector },
    );
  };
}
