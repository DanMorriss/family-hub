import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BillDraft } from '../core/bill-store';
import { Bills } from '../features/bills/bills';
import { UndoBar } from '../shared/undo-bar';
import { testBill } from './bills';

/** The bills page with the Undo bar beside it, as the app shell has. */
@Component({
  imports: [Bills, UndoBar],
  template: `<main>
      <h1 hidden>Shell</h1>
      <app-bills />
    </main>
    <app-undo-bar />`,
})
class Host {}

/** A bill to add, as testBill() but without what the store sets. */
export function billDraft(changes: Partial<BillDraft>): BillDraft {
  const { id: _id, createdAt: _c, updatedAt: _u, ...rest } = testBill();
  return { ...rest, ...changes };
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
/** Until the browser has drawn twice: a frame for styles to apply, and one after it. */
const nextFrames = () =>
  new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));

/** The bills page, in the document, with ways to find and work things in it. */
export async function openBillsPage() {
  const fixture: ComponentFixture<Host> = TestBed.createComponent(Host);
  document.body.append(fixture.nativeElement);
  const page = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => page().querySelector<T>(selector)!;

  /**
   * Until the page, and anything it does after rendering, has settled. That includes the frames
   * after: Signal Forms reads a date field's value back into its form when the field's validity
   * animation starts (AnimationInputValidityMonitor), a frame or so after it shows. Run on
   * sooner, a test can change the form in between, and that late read puts back what the field
   * showed before, as a person, a frame behind, never could.
   */
  async function settle(): Promise<void> {
    await fixture.whenStable();
    await wait(0);
    await nextFrames();
    await fixture.whenStable();
  }

  async function type(selector: string, value: string): Promise<void> {
    const input = el<HTMLInputElement>(selector);
    input.value = value;
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  /** Chooses the option with this label, as someone would. */
  async function choose(selector: string, label: string): Promise<void> {
    const select = el<HTMLSelectElement>(selector);
    const option = [...select.options].find((o) => o.textContent?.trim() === label);
    if (!option) throw new Error(`No option ${label} in ${selector}`);
    select.value = option.value;
    select.dispatchEvent(new Event('input'));
    select.dispatchEvent(new Event('change'));
    await settle();
  }

  await settle();
  return {
    page,
    el,
    all: (selector: string) =>
      [...page().querySelectorAll(selector)].map((e) => e.textContent?.replace(/\s+/g, ' ').trim()),
    button: (text: string, within = page()) =>
      [...within.querySelectorAll('button')].find((b) => b.textContent?.includes(text))!,
    settle,
    type,
    choose,
    close: () => fixture.nativeElement.remove(),
  };
}

export type BillsPage = Awaited<ReturnType<typeof openBillsPage>>;
