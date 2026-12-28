import { spring } from './spring';

describe('spring', () => {
  /** Runs a spring from 400 to 0, drawing frames only at these times (ms after it starts). */
  function run(...frames: number[]): { drawn: number[]; settled: boolean } {
    let next: FrameRequestCallback | undefined;
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((step) => {
      next = step;
      return 1;
    });
    const drawn: number[] = [];
    let settled = false;
    spring(
      400,
      0,
      0,
      (value) => drawn.push(value),
      () => (settled = true),
    );
    for (const ms of frames) next!(1000 + ms);
    return { drawn, settled };
  }

  it('is at rest in the next frame, however long the browser goes without drawing one', () => {
    const { drawn, settled } = run(16, 3000);
    expect(drawn[0]).toBeGreaterThan(300);
    expect(drawn[1]).toBe(0);
    expect(settled).toBe(true);
  });

  it("doesn't jump ahead when its first frame began before it did", () => {
    // On a busy machine, a frame's time can be from before the click that started the spring
    expect(run(-50).drawn).toEqual([400]);
  });
});
