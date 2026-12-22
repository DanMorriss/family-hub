/**
 * Does something that closes a sheet, and waits for its `close` event. The browser sends that a
 * little later, longer on a busy machine, and what follows (the next sheet, focus) waits for it.
 */
export async function closingSheet(root: HTMLElement, act: () => void): Promise<void> {
  // close doesn't bubble, so it's caught on the way down
  const closed = new Promise((resolve) =>
    root.addEventListener('close', resolve, { once: true, capture: true }),
  );
  act();
  await closed;
}
