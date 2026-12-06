// Every spec starts with nothing saved, as the stores read localStorage when they're created
beforeEach(() => localStorage.clear());

// `restoreMocks` only undoes spies before the next test, and spec files share a page, so one
// made in a file's last test would still be in place as the next file loads
afterEach(() => vi.restoreAllMocks());
