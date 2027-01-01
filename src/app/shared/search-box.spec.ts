import { Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { userEvent } from 'vitest/browser';
import { touch } from '../testing/pointer';
import { SearchBox } from './search-box';

@Component({
  imports: [SearchBox],
  template: `
    <div class="page-header">
      <h1>Recipes</h1>
      <div class="actions">
        <app-search-box boxId="find" label="Search recipes" [(query)]="query" />
        <button type="button" id="add" class="icon-button primary">+</button>
      </div>
    </div>
    <p id="plain">Plain text</p>
  `,
})
class Page {
  readonly query = signal('');
}

describe('SearchBox', () => {
  let fixture: ComponentFixture<Page>;
  beforeEach(async () => {
    fixture = TestBed.createComponent(Page);
    await fixture.whenStable();
  });

  // Or the next test's button would be drawn under the mouse, and be entered half made
  afterEach(() => userEvent.unhover(glass()));

  const el = <T extends HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;
  const glass = () => el<HTMLButtonElement>('#find-open');
  const box = () => el<HTMLInputElement>('#find');
  const isOpen = () => glass().getAttribute('aria-expanded') === 'true';

  async function open(text = ''): Promise<void> {
    await userEvent.click(glass());
    if (text) await userEvent.type(box(), text);
    await fixture.whenStable();
  }

  it('opens with the cursor in the box, during the click itself', async () => {
    expect(getComputedStyle(box()).visibility).toBe('hidden');
    glass().click();
    expect(document.activeElement).toBe(box());
    await fixture.whenStable();
    expect(isOpen()).toBe(true);
  });

  it('closes when something else is clicked, and keeps what was typed', async () => {
    await open('pasta');
    expect(fixture.componentInstance.query()).toBe('pasta');
    await userEvent.click(el('#plain'));
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
    expect(fixture.componentInstance.query()).toBe('pasta');
    expect(glass().textContent).toContain('showing “pasta”');
  });

  it('closes when Tab leaves it', async () => {
    await open();
    await userEvent.tab();
    await fixture.whenStable();
    expect(document.activeElement).toBe(el('#add'));
    expect(isOpen()).toBe(false);
  });

  it('closes when somewhere plain is tapped, though that leaves focus in the box', async () => {
    await open();
    box().dispatchEvent(touch('pointerup', 0, {}));
    await fixture.whenStable();
    expect(isOpen()).toBe(true);
    el('#plain').dispatchEvent(touch('pointerup', 0, {}));
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).not.toBe(box());
  });

  it('closes on Enter with the search kept, and on Escape with it cleared', async () => {
    await open('pasta');
    await userEvent.keyboard('{Enter}');
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(glass());
    expect(fixture.componentInstance.query()).toBe('pasta');

    await open();
    await userEvent.keyboard('{Escape}');
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
    expect(document.activeElement).toBe(glass());
    expect(fixture.componentInstance.query()).toBe('');
  });

  it('clears on Escape from its button too, but only while open', async () => {
    await open('pasta');
    await userEvent.tab({ shift: true });
    expect(document.activeElement).toBe(glass());
    expect(isOpen()).toBe(true);
    await userEvent.keyboard('{Escape}');
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
    expect(fixture.componentInstance.query()).toBe('');

    fixture.componentInstance.query.set('pie');
    await userEvent.keyboard('{Escape}');
    await fixture.whenStable();
    expect(fixture.componentInstance.query()).toBe('pie');
  });

  it('opens within the header when its buttons wrap below a long heading', async () => {
    el('.page-header').style.width = '288px';
    el('h1').textContent = 'A heading as long as the page';
    await open();
    const at = (selector: string) => el(selector).getBoundingClientRect();
    expect(at('.search-pill').top).toBeGreaterThan(at('h1').bottom);
    // Stretched as far as it goes: the header, less the button beside it and the gap
    await vi.waitFor(() => expect(at('.search-pill').width).toBeCloseTo(288 - 48, 0));
    expect(at('.search-pill').left).toBeCloseTo(at('.page-header').left, 0);
    expect(at('.search-pill').right).toBeLessThan(at('#add').left);
  });

  it('closes from its own button, rather than closing and opening again', async () => {
    await open();
    await userEvent.click(glass());
    await fixture.whenStable();
    expect(isOpen()).toBe(false);
  });
});
