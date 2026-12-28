import { Component, viewChild } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { page } from 'vitest/browser';
import { touch } from '../testing/pointer';
import { Sheet } from './sheet';

@Component({
  imports: [Sheet],
  template: `
    <button id="opener" type="button" (click)="sheet().open()">Open</button>
    <dialog appSheet class="picker" aria-labelledby="title">
      <div class="sheet-grabber" aria-hidden="true"></div>
      <div class="picker-body">
        <h2 id="title">Choose</h2>
        <!-- As tall as a short list of recipes -->
        <div style="height: 300px"></div>
        <button type="button" (click)="sheet().dismiss()">Cancel</button>
      </div>
    </dialog>
  `,
})
class Host {
  readonly sheet = viewChild.required(Sheet);
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const nextFrame = () => new Promise((resolve) => requestAnimationFrame(resolve));

describe('Sheet (dialogs on a phone)', () => {
  let host: HTMLElement;
  let size: [number, number];

  beforeEach(async () => {
    size = [innerWidth, innerHeight];
    await page.viewport(375, 812);
    // The page can take a moment to take the new size on a busy machine
    await vi.waitFor(() => expect([innerWidth, innerHeight]).toEqual([375, 812]), {
      timeout: 10_000,
    });
    const fixture = TestBed.createComponent(Host);
    fixture.autoDetectChanges();
    await fixture.whenStable();
    host = fixture.nativeElement as HTMLElement;
    const opener = host.querySelector<HTMLButtonElement>('#opener')!;
    opener.focus();
    opener.click();
    await settled();
  });

  afterEach(async () => {
    await page.viewport(...size);
  });

  const dialog = () => host.querySelector('dialog')!;
  const top = () => Math.round(dialog().getBoundingClientRect().top);

  /**
   * Waits for the sheet to stop moving, at rest or gone. A busy machine can go most of a second
   * without drawing a frame, so how long that takes can't be known.
   */
  async function settled(): Promise<void> {
    await vi.waitFor(
      () => {
        expect(dialog().style.transform).toBe('');
        expect(dialog().classList).not.toContain('sheet-closing');
      },
      { timeout: 10_000 },
    );
  }

  /** Drags the handle by `dy` px over `ms`, like a finger, and waits for it to settle. */
  async function drag(dy: number, ms: number): Promise<void> {
    const handle = host.querySelector('.sheet-grabber')!;
    const box = handle.getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    const at = (type: string, part: number) =>
      touch(type, ms * part, { clientX: x, clientY: y + dy * part });
    handle.dispatchEvent(at('pointerdown', 0));
    for (let i = 1; i <= 10; i++) dialog().dispatchEvent(at('pointermove', i / 10));
    dialog().dispatchEvent(at('pointerup', 1));
    await settled();
  }

  it('rises from the bottom of the screen', () => {
    expect(dialog().open).toBe(true);
    expect(Math.round(dialog().getBoundingClientRect().bottom)).toBe(812);
    expect(dialog().style.transform).toBe('');
  });

  it('springs back from a short, slow drag', async () => {
    const resting = top();
    await drag(80, 500);
    expect(dialog().open).toBe(true);
    expect(top()).toBe(resting);
  });

  it('stays open when its handle is just tapped, and closes on the dimmed background', async () => {
    const handle = host.querySelector('.sheet-grabber')!;
    const box = handle.getBoundingClientRect();
    const at = (type: string) => touch(type, 0, { clientX: box.left + 5, clientY: box.top + 5 });
    handle.dispatchEvent(at('pointerdown'));
    dialog().dispatchEvent(at('pointerup'));
    // With the pointer captured, the tap's click lands on the dialog itself
    dialog().click();
    expect(dialog().open).toBe(true);
    // Clicks are ignored for 400 ms after a tap; a busy machine only makes this wait longer
    await wait(500);
    expect(dialog().open).toBe(true);

    dialog().click();
    expect(dialog().open).toBe(false);
  });

  it('stays open when a press inside it is let go outside', () => {
    const press = (on: Element) =>
      on.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true }));
    press(host.querySelector('.picker-body button')!);
    // The browser gives the click to what holds both ends of the press: the dialog
    dialog().click();
    expect(dialog().open).toBe(true);
    press(dialog());
    dialog().click();
    expect(dialog().open).toBe(false);
  });

  it('is dragged away, or flicked away, by its handle', async () => {
    await drag(500, 800);
    expect(dialog().open).toBe(false);
    expect(document.activeElement?.id).toBe('opener');

    host.querySelector<HTMLButtonElement>('#opener')!.click();
    await settled();
    await drag(60, 50);
    expect(dialog().open).toBe(false);
  });

  it('closes at once on Escape, leaving a copy nobody can use as it goes', async () => {
    dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(dialog().open).toBe(false);
    expect(dialog().inert).toBe(true);
    expect(dialog().classList).toContain('sheet-closing');
    await settled();
    expect(getComputedStyle(dialog()).display).toBe('none');
  });

  it('can open again while it is still leaving', async () => {
    host.querySelector<HTMLButtonElement>('.picker-body button')!.click();
    host.querySelector<HTMLButtonElement>('#opener')!.click();
    expect(dialog().open).toBe(true);
    expect(dialog().inert).toBe(false);
    expect(dialog().classList).not.toContain('sheet-closing');
    // The leaving it interrupted would move it again in the next frames, if it hadn't stopped
    for (let i = 0; i < 3; i++) {
      await nextFrame();
      expect(dialog().style.transform).toBe('');
    }
    expect(dialog().open).toBe(true);
  });
});
