import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';
import {
  FakeWakeLock,
  fakeWakeLock,
  restoreWakeLock,
  setVisibility,
} from '../../testing/fake-wake-lock';
import { CookMode } from './cook-mode';

describe('Cook mode', () => {
  let fixture: ComponentFixture<CookMode>;
  let wakeLock: FakeWakeLock | undefined;

  async function render(steps = ['Fry the onion.', 'Add the lentils and simmer.']): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([{ path: '**', children: [] }])] });
    const dal = TestBed.inject(RecipeStore).add({
      name: 'Dal',
      servings: 2,
      steps,
      ingredients: [{ name: 'red lentils', quantity: 250, unit: 'g', aisle: 'pantry' }],
    });
    fixture = TestBed.createComponent(CookMode);
    fixture.componentRef.setInput('id', dal.id);
    await settle();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  beforeEach(() => {
    wakeLock = fakeWakeLock();
  });

  afterEach(() => {
    fixture?.destroy();
    restoreWakeLock();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const button = (label: string) =>
    [...page().querySelectorAll<HTMLButtonElement>('.cook-controls button')].find(
      (b) => b.textContent?.trim() === label,
    )!;
  /** The page that can be reached: the others are inert. */
  const showing = () =>
    [...page().querySelectorAll<HTMLElement>('.cook-page')]
      .filter((p) => !p.inert)
      .map((p) => p.querySelector('h2')?.textContent);
  const progress = () => page().querySelector('.cook-progress')?.textContent?.trim();
  const spoken = () => page().querySelector('[aria-live]')?.textContent?.trim();
  const key = (name: string) =>
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true }));

  it('can be tapped anywhere on its buttons, up to their edges', async () => {
    await render();
    const next = button('Next');
    next.scrollIntoView({ block: 'center' });
    const box = next.getBoundingClientRect();
    for (const y of [box.top + 2, box.bottom - 2]) {
      expect(document.elementFromPoint(box.left + box.width / 2, y)).toBe(next);
    }
  });

  it('starts with the ingredients, then goes one step at a time', async () => {
    await render();
    expect(showing()).toEqual(['Ingredients']);
    expect(progress()).toBe('2 steps');
    expect(button('Previous').disabled).toBe(true);

    button('Next').click();
    await settle();
    expect(showing()).toEqual(['Step 1']);
    expect(progress()).toBe('Step 1 of 2');
    expect(spoken()).toBe('Step 1 of 2. Fry the onion.');

    button('Next').click();
    await settle();
    expect(showing()).toEqual(['Step 2']);
    expect(button('Finished')).toBeDefined();
  });

  it('moves with the arrow keys, and no further than the ends', async () => {
    await render();
    key('ArrowLeft');
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');
    await settle();
    expect(showing()).toEqual(['Step 2']);
    key('ArrowLeft');
    await settle();
    expect(showing()).toEqual(['Step 1']);
  });

  it('puts focus on Next when Previous turns off at the start', async () => {
    await render();
    button('Next').click();
    await settle();
    button('Previous').focus();
    button('Previous').click();
    await settle();
    expect(showing()).toEqual(['Ingredients']);
    expect(document.activeElement).toBe(button('Next'));
  });

  it('goes back to the recipe when finished', async () => {
    await render(['Serve.']);
    const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');
    button('Next').click();
    await settle();
    button('Finished').click();
    expect(navigate).toHaveBeenCalledWith(['/recipes', expect.any(String)]);
  });

  it('keeps the screen on while it is open, and lets go after', async () => {
    await render();
    expect(wakeLock!.holding).toBe(true);
    expect(page().textContent).toContain('screen will stay on');

    setVisibility('hidden');
    await wakeLock!.held[0].release();
    setVisibility('visible');
    await settle();
    expect(wakeLock!.holding).toBe(true);

    fixture.destroy();
    expect(wakeLock!.holding).toBe(false);
  });

  it("doesn't promise to keep the screen on where it can't", async () => {
    wakeLock = fakeWakeLock(false);
    await render();
    expect(page().textContent).not.toContain('screen will stay on');
  });

  it('leaves arrow keys with a modifier, or in a text field, to the browser', async () => {
    await render();
    const back = new KeyboardEvent('keydown', {
      key: 'ArrowRight',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    document.body.dispatchEvent(back);
    expect(back.defaultPrevented).toBe(false);

    const field = document.createElement('input');
    document.body.append(field);
    field.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    field.remove();
    await settle();
    expect(showing()).toEqual(['Ingredients']);
  });

  it('stays on the last step there is if steps are taken away', async () => {
    await render(['One.', 'Two.', 'Three.']);
    key('ArrowRight');
    key('ArrowRight');
    key('ArrowRight');
    await settle();
    expect(progress()).toBe('Step 3 of 3');

    const store = TestBed.inject(RecipeStore);
    const dal = store.recipes()[0];
    store.update({ ...dal, steps: ['One.'] });
    await settle();
    expect(progress()).toBe('Step 1 of 1');
    expect(showing()).toEqual(['Step 1']);
    expect(button('Finished')).toBeDefined();
  });
});
