import { defineConfig } from 'vitest/config';

// Extra Vitest settings on top of what `ng test` configures (tests run in headless Chromium).
export default defineConfig({
  test: {
    // Undo vi.spyOn() spies after each test
    restoreMocks: true,
  },
});
