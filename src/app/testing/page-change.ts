/**
 * For tests that really animate changing page: call it in beforeEach, and what it returns once
 * the test has finished. They run in an iframe, where Chromium can crash if a CSS transition is
 * running as it takes its pictures of the pages. (The app itself isn't in one, and hasn't been
 * seen to do it.)
 */
export function withoutTransitions(): () => void {
  const style = document.createElement('style');
  style.textContent = '*, *::before, *::after { transition: none !important }';
  document.head.append(style);
  return () => style.remove();
}
