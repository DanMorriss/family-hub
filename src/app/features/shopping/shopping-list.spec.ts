import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { ShoppingListService } from '../../core/shopping-list.service';
import { ShoppingList } from './shopping-list';

/** Stands in for the Screen Wake Lock API, which a test can't see working. */
class FakeWakeLock {
  readonly held: FakeSentinel[] = [];
  requests = 0;

  async request(): Promise<FakeSentinel> {
    this.requests++;
    const sentinel = new FakeSentinel();
    this.held.push(sentinel);
    return sentinel;
  }

  get holding(): boolean {
    return this.held.some((s) => !s.released);
  }
}

class FakeSentinel extends EventTarget {
  released = false;

  async release(): Promise<void> {
    if (this.released) return;
    this.released = true;
    this.dispatchEvent(new Event('release'));
  }
}

function setVisibility(state: DocumentVisibilityState): void {
  Object.defineProperty(document, 'visibilityState', { value: state, configurable: true });
  document.dispatchEvent(new Event('visibilitychange'));
}

describe('Shopping list', () => {
  let fixture: ComponentFixture<ShoppingList>;
  let list: ShoppingListService;
  let wakeLock: FakeWakeLock | undefined;

  async function render(): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    list = TestBed.inject(ShoppingListService);
    for (const name of ['Apples', 'Bananas', 'Carrots']) list.addManual(name, 'produce');
    fixture = TestBed.createComponent(ShoppingList);
    await settle();
  }

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
  }

  function fakeWakeLock(supported = true): void {
    wakeLock = supported ? new FakeWakeLock() : undefined;
    Object.defineProperty(navigator, 'wakeLock', { value: wakeLock, configurable: true });
  }

  afterEach(() => {
    fixture?.destroy();
    Reflect.deleteProperty(navigator, 'wakeLock');
    Reflect.deleteProperty(document, 'visibilityState');
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...page().querySelectorAll('.checklist li .item-name')].map((n) => n.textContent);
  const checkbox = (name: string) =>
    [...page().querySelectorAll<HTMLLabelElement>('.checklist label')]
      .find((l) => l.querySelector('.item-name')?.textContent === name)!
      .querySelector('input')!;
  const screenSwitch = () => page().querySelector<HTMLInputElement>('input[role="switch"]');

  describe('ticking', () => {
    beforeEach(async () => {
      fakeWakeLock();
      await render();
    });

    it('sinks a ticked item to the bottom of its aisle, keeping focus on its checkbox', async () => {
      const apples = checkbox('Apples');
      apples.focus();
      apples.click();
      await settle();

      expect(rows()).toEqual(['Bananas', 'Carrots', 'Apples']);
      expect(document.activeElement).toBe(apples);
      expect(apples.checked).toBe(true);
      expect(page().querySelector('[aria-live]')?.textContent).toContain(
        'Apples moved to the bottom of Fruit & veg.',
      );
    });

    it('brings an item back up when unticked, focus still on it', async () => {
      checkbox('Apples').click();
      await settle();
      const apples = checkbox('Apples');
      apples.focus();
      apples.click();
      await settle();

      expect(rows()).toEqual(['Apples', 'Bananas', 'Carrots']);
      expect(document.activeElement).toBe(apples);
      expect(apples.checked).toBe(false);
    });

    it('moves everything back with Untick all', async () => {
      checkbox('Apples').click();
      checkbox('Bananas').click();
      await settle();
      expect(rows()).toEqual(['Carrots', 'Apples', 'Bananas']);

      page().querySelector<HTMLButtonElement>('.actions button:last-child')!.click();
      await settle();
      expect(rows()).toEqual(['Apples', 'Bananas', 'Carrots']);
    });
  });

  describe('keeping the screen on', () => {
    it('is on by default, and lets go when the page is left', async () => {
      fakeWakeLock();
      await render();

      expect(screenSwitch()?.checked).toBe(true);
      expect(wakeLock!.holding).toBe(true);

      fixture.destroy();
      expect(wakeLock!.holding).toBe(false);
    });

    it('lets go when switched off, remembering that on this device', async () => {
      fakeWakeLock();
      await render();
      screenSwitch()!.click();
      await settle();

      expect(wakeLock!.holding).toBe(false);
      expect(localStorage.getItem('meal-planner:v1:keep-screen-on')).toBe('false');

      fixture.destroy();
      fixture = TestBed.createComponent(ShoppingList);
      await settle();
      expect(screenSwitch()?.checked).toBe(false);
      expect(wakeLock!.holding).toBe(false);

      screenSwitch()!.click();
      await settle();
      expect(wakeLock!.holding).toBe(true);
    });

    it('takes it again when the page comes back into view', async () => {
      fakeWakeLock();
      await render();

      // The browser lets go of it whenever the page is hidden
      setVisibility('hidden');
      await wakeLock!.held[0].release();
      await settle();
      expect(wakeLock!.holding).toBe(false);

      setVisibility('visible');
      await settle();
      expect(wakeLock!.requests).toBe(2);
      expect(wakeLock!.holding).toBe(true);
    });

    it('leaves the switch out where the browser cannot keep the screen on', async () => {
      fakeWakeLock(false);
      await render();
      expect(screenSwitch()).toBeNull();
    });
  });
});
