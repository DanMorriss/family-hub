import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { cdp } from 'vitest/browser';
import { TabBubble } from './tab-bubble';

@Component({
  imports: [TabBubble],
  template: `
    <div style="position: relative; display: flex; border: 3px solid" [style.width.px]="width()">
      <app-tab-bubble [current]="current()" />
      @for (tab of ['a', 'b', 'c']; track tab) {
        <a [id]="tab" style="flex: 1" [attr.aria-current]="tab === current() ? 'page' : null">{{
          tab
        }}</a>
      }
    </div>
  `,
})
class Tabs {
  readonly current = signal<string | undefined>('a');
  readonly width = signal(306);
}

describe('TabBubble', () => {
  let fixture: ComponentFixture<Tabs>;

  beforeEach(async () => {
    fixture = TestBed.createComponent(Tabs);
    await fixture.whenStable();
  });

  const root = () => fixture.nativeElement as HTMLElement;
  const bubble = () => root().querySelector<HTMLElement>('app-tab-bubble')!;
  /** Its left and right edges, from the inside of the row: each tab is 100 wide. */
  const edges = () => {
    const from = bubble().parentElement!.getBoundingClientRect().left + 3;
    const { left, right } = bubble().getBoundingClientRect();
    return [Math.round(left - from), Math.round(right - from)];
  };
  const opacity = () => Number(getComputedStyle(bubble()).opacity);
  const motion = () =>
    bubble()
      .getAnimations()
      .find((a) => (a.effect as KeyframeEffect).getKeyframes().some((k) => 'transform' in k));
  const settle = () =>
    bubble()
      .getAnimations()
      .forEach((a) => a.finish());
  const go = async (tab: string | undefined) => {
    fixture.componentInstance.current.set(tab);
    await fixture.whenStable();
  };
  /** Holds the motion part of the way through. */
  const holdAt = (progress: number) => {
    const animation = motion()!;
    animation.pause();
    animation.currentTime = progress * Number(animation.effect!.getComputedTiming().duration);
  };

  it('starts on the current tab, without moving there', () => {
    expect(bubble().getAnimations()).toEqual([]);
    expect(edges()).toEqual([0, 100]);
    expect(opacity()).toBe(1);
  });

  it('stretches, travels at its own size, squashes up and settles', async () => {
    await go('c');
    holdAt(0);
    expect(edges()).toEqual([0, 100]);
    holdAt(0.24);
    expect(edges()).toEqual([0, 120]);
    holdAt(0.5);
    const [left, right] = edges();
    expect(right - left).toBe(100);
    expect(left).toBeGreaterThan(80);
    holdAt(0.66 + 0.34 * 0.42);
    expect(edges()).toEqual([215, 300]);
    settle();
    expect(edges()).toEqual([200, 300]);
  });

  it('does the same going back the other way', async () => {
    await go('c');
    settle();
    await go('a');
    holdAt(0.24);
    expect(edges()).toEqual([180, 300]);
    holdAt(0.66 + 0.34 * 0.42);
    expect(edges()).toEqual([0, 85]);
  });

  it('carries on from where it is when sent somewhere else on the way', async () => {
    await go('c');
    holdAt(0.5);
    const [left, right] = edges();
    motion()!.play();
    await go('b');
    holdAt(0);
    // It may have moved on a little between the two
    expect(edges()[0]).toBeGreaterThanOrEqual(left);
    expect(edges()[0]).toBeLessThan(200);
    expect(edges()[1] - edges()[0]).toBeCloseTo(right - left, -1);
    settle();
    expect(edges()).toEqual([100, 200]);
  });

  it('keeps to its tab when the row changes size, without animating', async () => {
    await go('b');
    settle();
    fixture.componentInstance.width.set(606);
    await vi.waitFor(() => expect(edges()).toEqual([200, 400]));
    expect(motion()).toBeUndefined();
  });

  it('fades away with no current tab, and back in at the new one', async () => {
    await go(undefined);
    expect(motion()).toBeUndefined();
    settle();
    expect(opacity()).toBe(0);

    await go('c');
    expect(motion()).toBeUndefined();
    expect(edges()).toEqual([200, 300]);
    settle();
    expect(opacity()).toBe(1);
  });

  it('only fades under reduced motion', async () => {
    const reduce = (value: string) =>
      cdp().send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }],
      });
    await reduce('reduce');
    onTestFinished(async () => void (await reduce('')));
    await go('c');
    expect(motion()).toBeUndefined();
    expect(bubble().getAnimations()).toHaveLength(1);
    expect(edges()).toEqual([200, 300]);
  });
});
