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
