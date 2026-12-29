/**
 * For tests that really animate changing page: call it in beforeEach, and what it returns once
 * the test has finished. They run in an iframe, where Chromium can crash if something is
 * animating as it takes its pictures of the pages: CSS transitions, and the tabs' bubble, which
 * tab-bubble.spec.ts covers. (The app itself isn't in one, and hasn't been seen to do it.)
 */
export function withoutTransitions(): () => void {
  const style = document.createElement('style');
  style.textContent =
    '*, *::before, *::after { transition: none !important } app-tab-bubble { display: none !important }';
  document.head.append(style);
  return () => style.remove();
}
