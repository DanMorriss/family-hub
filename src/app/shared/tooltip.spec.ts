import { Component, viewChild } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { userEvent } from 'vitest/browser';
import { touch } from '../testing/pointer';
import { Sheet } from './sheet';
import { Tooltip } from './tooltip';

@Component({
  imports: [Sheet, Tooltip],
  template: `
    <button type="button" id="first" appTooltip="Copy list" (click)="pressed = pressed + 1">
      C
    </button>
    <button type="button" id="second" appTooltip="Untick all">U</button>
    <dialog appSheet>
      <button type="button">Other</button>
      <button type="button" id="inside" appTooltip="Remove">R</button>
    </dialog>
  `,
  styles: `
    button {
      margin: 6rem 1rem 0;
    }
  `,
})
class Page {
  pressed = 0;
  readonly sheet = viewChild.required(Sheet);
}

describe('Tooltips', () => {
  let fixture: ComponentFixture<Page>;
  beforeEach(async () => {
    fixture = TestBed.createComponent(Page);
    await fixture.whenStable();
  });
  afterEach(() => void vi.useRealTimers());

  const page = () => fixture.nativeElement as HTMLElement;
  const button = (id: string) => page().querySelector<HTMLButtonElement>(`#${id}`)!;
  const tips = () => [...document.querySelectorAll('.tooltip')].map((t) => t.textContent);
  const mouse = (type: string, target: Element) =>
    target.dispatchEvent(new PointerEvent(type, { pointerType: 'mouse' }));
  const finger = (type: string, y = 100) =>
    button('first').dispatchEvent(touch(type, 0, { clientX: 20, clientY: y }));

  it('names a button once a mouse has rested on it, and the next at once', () => {
    vi.useFakeTimers();
    mouse('pointerenter', button('first'));
    vi.advanceTimersByTime(400);
    expect(tips()).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(tips()).toEqual(['Copy list']);
    const tip = document.querySelector('.tooltip')!;
    expect(tip.getAttribute('aria-hidden')).toBe('true');

    // The mouse can move onto it
    mouse('pointerleave', button('first'));
    mouse('pointerenter', tip);
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual(['Copy list']);

    mouse('pointerleave', tip);
    mouse('pointerenter', button('second'));
    vi.advanceTimersByTime(1);
    expect(tips()).toEqual(['Untick all']);
    mouse('pointerleave', button('second'));
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual([]);
  });

  it('never comes once the button is pressed', () => {
    vi.useFakeTimers();
    mouse('pointerenter', button('first'));
    mouse('pointerdown', button('first'));
    button('first').click();
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual([]);
    expect(fixture.componentInstance.pressed).toBe(1);
  });

  it('names one held by a finger, without pressing it', () => {
    vi.useFakeTimers();
    finger('pointerdown');
    vi.advanceTimersByTime(500);
    expect(tips()).toEqual(['Copy list']);
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    button('first').dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    finger('pointerup');
    button('first').click();
    expect(fixture.componentInstance.pressed).toBe(0);
    // Long enough to read
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual(['Copy list']);
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual([]);

    // A tap still presses it
    finger('pointerdown');
    vi.advanceTimersByTime(100);
    finger('pointerup');
    button('first').click();
    vi.advanceTimersByTime(1000);
    expect(fixture.componentInstance.pressed).toBe(1);
    expect(tips()).toEqual([]);
  });

  it('leaves alone a finger that moves to scroll or drag, and later presses', () => {
    vi.useFakeTimers();
    finger('pointerdown');
    finger('pointermove', 130);
    vi.advanceTimersByTime(1000);
    expect(tips()).toEqual([]);

    finger('pointerdown');
    vi.advanceTimersByTime(500);
    expect(tips()).toEqual(['Copy list']);
    finger('pointermove', 130);
    expect(tips()).toEqual([]);
    finger('pointercancel');
    vi.advanceTimersByTime(500);
    button('first').click();
    expect(fixture.componentInstance.pressed).toBe(1);
  });

  it('names one reached with Tab, but not one the app puts focus on', async () => {
    button('first').focus();
    expect(tips()).toEqual([]);
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(button('second'));
    expect(tips()).toEqual(['Untick all']);
    await userEvent.keyboard('{Escape}');
    expect(tips()).toEqual([]);
    expect(document.activeElement).toBe(button('second'));
  });

  it('keeps one shown by Tab as a mouse passes, until the button is used', async () => {
    for (const use of ['{ArrowDown}', '{Enter}']) {
      button('first').focus();
      await userEvent.keyboard('{Tab}');
      vi.useFakeTimers();
      mouse('pointerenter', button('second'));
      mouse('pointerleave', button('second'));
      vi.advanceTimersByTime(1000);
      vi.useRealTimers();
      expect(tips()).toEqual(['Untick all']);
      await userEvent.keyboard(use);
      expect(tips()).toEqual([]);
    }
    button('first').focus();
    await userEvent.keyboard('{Tab}');
    mouse('pointerdown', document.body);
    expect(tips()).toEqual([]);
  });

  it('leaves later presses alone once a swipe has taken the finger over', () => {
    vi.useFakeTimers();
    finger('pointerdown');
    vi.advanceTimersByTime(500);
    finger('pointermove', 130);
    finger('lostpointercapture');
    vi.advanceTimersByTime(500);
    button('first').click();
    expect(fixture.componentInstance.pressed).toBe(1);
  });

  it('shows over a sheet, and Escape hides it before closing the sheet', async () => {
    const dialog = page().querySelector('dialog')!;
    fixture.componentInstance.sheet().open();
    await userEvent.keyboard('{Tab}');
    expect(document.activeElement).toBe(button('inside'));
    expect(tips()).toEqual(['Remove']);
    expect(document.querySelector('.tooltip')!.matches('dialog :popover-open')).toBe(true);
    await userEvent.keyboard('{Escape}');
    expect(tips()).toEqual([]);
    expect(dialog.open).toBe(true);
    await userEvent.keyboard('{Escape}');
    await vi.waitFor(() => expect(dialog.open).toBe(false));
  });

  it('goes with its button', () => {
    vi.useFakeTimers();
    mouse('pointerenter', button('first'));
    vi.advanceTimersByTime(600);
    expect(tips().length).toBe(1);
    fixture.destroy();
    expect(tips()).toEqual([]);
  });
});
