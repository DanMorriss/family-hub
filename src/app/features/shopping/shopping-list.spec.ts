import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RecipeStore } from '../../core/recipe-store';
import { ShoppingListService } from '../../core/shopping-list.service';
import { UndoService } from '../../shared/undo';
import {
  FakeWakeLock,
  fakeWakeLock as installWakeLock,
  restoreWakeLock,
  setVisibility,
} from '../../testing/fake-wake-lock';
import { closingSheet } from '../../testing/sheets';
import { ShoppingList } from './shopping-list';

describe('Shopping list', () => {
  let fixture: ComponentFixture<ShoppingList>;
  let list: ShoppingListService;
  let wakeLock: FakeWakeLock | undefined;

  /** The page, with three extras, and anything else seed() sets up first. */
  async function render(seed?: () => void): Promise<void> {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    seed?.();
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
    wakeLock = installWakeLock(supported);
  }

  afterEach(() => {
    fixture?.destroy();
    restoreWakeLock();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const rows = () =>
    [...page().querySelectorAll('.checklist li .item-name')].map((n) => n.textContent);
  const checkbox = (name: string) =>
    [...page().querySelectorAll<HTMLLabelElement>('.checklist label')]
      .find((l) => l.querySelector('.item-name')?.textContent === name)!
      .querySelector('input')!;
  const screenSwitch = () => page().querySelector<HTMLInputElement>('input[role="switch"]');

  describe('adding an item', () => {
    const dialog = () => page().querySelector<HTMLDialogElement>('.add-item-sheet')!;
    const opener = () => page().querySelector<HTMLButtonElement>('#add-item')!;
    const box = () => dialog().querySelector<HTMLInputElement>('#extra-name')!;
    const press = async (text: string) => {
      [...dialog().querySelectorAll('button')].find((b) => b.textContent === text)!.click();
      await settle();
    };
    const type = async (text: string) => {
      box().value = text;
      box().dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };

    it('opens a sheet from the top of the page, to add one after another', async () => {
      await render();
      opener().focus();
      opener().click();
      await settle();
      expect(dialog().open).toBe(true);
      expect(document.activeElement).toBe(box());

      for (const name of ['Dates', 'Eggs']) {
        await type(name);
        await press('Add');
        expect(dialog().open).toBe(true);
        expect(document.activeElement).toBe(box());
      }
      expect(rows()).toEqual(expect.arrayContaining(['Dates', 'Eggs']));

      await type('Half typed');
      await closingSheet(page(), () => void press('Done'));
      await settle();
      expect(dialog().open).toBe(false);
      expect(document.activeElement).toBe(opener());

      // Starts afresh
      opener().click();
      await settle();
      expect(box().value).toBe('');
      expect(document.activeElement).toBe(box());
      expect(dialog().querySelector('.added')!.textContent).toBe('');
    });

    it('says what is missing, and stays open', async () => {
      await render();
      opener().click();
      await settle();
      await press('Add');
      expect(dialog().open).toBe(true);
      expect(dialog().querySelector('.error')!.textContent).toBe('Enter an item to add.');
      expect(document.activeElement).toBe(box());
    });

    it('puts focus on the button at the top when the empty list’s own has gone', async () => {
      await render();
      list.remove(list.items());
      await settle();
      const own = [...page().querySelectorAll<HTMLButtonElement>('.empty-state button')][0];
      own.focus();
      own.click();
      await settle();
      await type('Dates');
      await press('Add');
      expect(page().querySelector('.empty-state')).toBeNull();
      await closingSheet(page(), () => void press('Done'));
      await vi.waitFor(() => expect(document.activeElement).toBe(opener()));
    });
  });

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

    it('puts focus on the heading when an unticked row joins another', async () => {
      // The heading is looked for in <main>, which is the app shell's
      const main = document.createElement('main');
      page().replaceWith(main);
      main.append(page());
      onTestFinished(() => main.remove());
      const recipes = TestBed.inject(RecipeStore);
      const salt = (quantity: number | null) =>
        recipes.add({
          name: 'Salty',
          servings: 1,
          steps: [],
          ingredients: [
            { name: 'salt', quantity, unit: quantity === null ? null : 'g', aisle: 'pantry' },
          ],
        });
      list.addRecipe(salt(null));
      await settle();
      checkbox('salt').click();
      await settle();
      list.addRecipe(salt(200));
      await settle();
      const ticked = page().querySelector<HTMLInputElement>('.checklist .checked input')!;
      ticked.focus();
      ticked.click();
      await settle();
      expect(rows().filter((name) => name === 'salt')).toHaveLength(1);
      expect(document.activeElement?.tagName).toBe('H1');
      expect(page().querySelector('[aria-live]')?.textContent).toContain(
        'salt is back on the list',
      );
    });

    it('moves everything back with Untick all', async () => {
      checkbox('Apples').click();
      checkbox('Bananas').click();
      await settle();
      expect(rows()).toEqual(['Carrots', 'Apples', 'Bananas']);

      page().querySelector<HTMLButtonElement>('.actions [appTooltip="Untick all"]')!.click();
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

  describe('moving an item to another aisle', () => {
    beforeEach(async () => {
      fakeWakeLock();
      await render();
    });

    const moveButton = (name: string) =>
      [...page().querySelectorAll<HTMLButtonElement>('[data-move]')].find((b) =>
        b.textContent?.includes(name),
      )!;
    const dialog = () => page().querySelector('app-aisle-picker dialog') as HTMLDialogElement;
    const aisleOf = (name: string) =>
      [...page().querySelectorAll('.aisle')]
        .find((s) => s.textContent?.includes(name))
        ?.querySelector('h2')?.textContent;

    it('asks which aisle, moves it there, and keeps focus on it', async () => {
      moveButton('Bananas').focus();
      moveButton('Bananas').click();
      await settle();
      expect(dialog().open).toBe(true);
      expect(dialog().querySelector('[aria-current="true"]')?.textContent).toContain('Fruit & veg');
      // It opens on the aisle the item is in now
      expect(document.activeElement).toBe(dialog().querySelector('[aria-current="true"]'));

      [...dialog().querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Bakery'))!
        .click();
      await settle();

      expect(dialog().open).toBe(false);
      expect(aisleOf('Bananas')).toBe('Bakery');
      expect(document.activeElement).toBe(moveButton('Bananas'));
      expect(page().querySelector('.status')?.textContent).toContain('Moved Bananas to Bakery.');
    });

    it('leaves it where it was on Cancel, with focus back on its button', async () => {
      moveButton('Apples').focus();
      moveButton('Apples').click();
      await settle();
      [...dialog().querySelectorAll('button')]
        .find((b) => b.textContent?.includes('Cancel'))!
        .click();
      await settle();

      expect(dialog().open).toBe(false);
      expect(aisleOf('Apples')).toBe('Fruit & veg');
      expect(document.activeElement).toBe(moveButton('Apples'));
    });
  });

  describe('editing an item', () => {
    beforeEach(async () => {
      fakeWakeLock();
      await render();
    });

    const editButton = (name: string) =>
      [...page().querySelectorAll<HTMLButtonElement>('[data-edit]')].find((b) =>
        b.textContent?.includes(name),
      )!;
    const dialog = () => page().querySelector('app-item-editor dialog') as HTMLDialogElement;
    const field = () => dialog().querySelector('input')!;
    const dialogButton = (text: string) =>
      [...dialog().querySelectorAll('button')].find((b) => b.textContent?.trim() === text)!;

    it('changes its name and amount, and keeps focus on it', async () => {
      editButton('Bananas').focus();
      editButton('Bananas').click();
      await settle();
      expect(dialog().open).toBe(true);
      expect(document.activeElement).toBe(field());
      expect(field().value).toBe('Bananas');

      field().value = '6 plantains';
      field().dispatchEvent(new Event('input'));
      dialogButton('Save').click();
      await settle();

      expect(dialog().open).toBe(false);
      expect(rows()).toEqual(['Apples', 'plantains', 'Carrots']);
      expect(page().querySelectorAll('.item-qty')[0]?.textContent).toContain('6');
      expect(document.activeElement).toBe(editButton('plantains'));
      expect(page().querySelector('.status')?.textContent).toContain(
        'Changed Bananas to 6 plantains.',
      );

      TestBed.inject(UndoService).undo();
      await settle();
      expect(rows()).toEqual(['Apples', 'Bananas', 'Carrots']);
    });

    it('asks for something rather than saving nothing, focus back in the field', async () => {
      editButton('Apples').click();
      await settle();
      field().value = '   ';
      field().dispatchEvent(new Event('input'));
      dialogButton('Save').click();
      await settle();

      expect(dialog().open).toBe(true);
      expect(field().getAttribute('aria-invalid')).toBe('true');
      expect(dialog().querySelector('.error')?.textContent).toContain('Enter the item.');
      expect(document.activeElement).toBe(field());
    });

    it('leaves it as it was on Cancel, with focus back on its button', async () => {
      editButton('Carrots').focus();
      editButton('Carrots').click();
      await settle();
      field().value = 'Parsnips';
      field().dispatchEvent(new Event('input'));
      dialogButton('Cancel').click();
      await settle();

      expect(dialog().open).toBe(false);
      expect(rows()).toEqual(['Apples', 'Bananas', 'Carrots']);
      expect(document.activeElement).toBe(editButton('Carrots'));
    });
  });

  describe('removing', () => {
    beforeEach(() => render());

    const button = (text: string) =>
      [...page().querySelectorAll<HTMLButtonElement>('button')].find(
        (b) => b.textContent?.replace(/\s+/g, ' ').trim() === text,
      )!;

    it('removes one item, with Undo', async () => {
      button('Remove Bananas').click();
      await settle();
      expect(rows()).toEqual(['Apples', 'Carrots']);
      const undo = TestBed.inject(UndoService);
      expect(undo.offer()?.message).toBe('Removed Bananas.');
      undo.undo();
      await settle();
      expect(rows()).toEqual(['Apples', 'Bananas', 'Carrots']);
    });

    it('removes the ticked items at once, and has no Print button', async () => {
      expect(button('Remove ticked items').disabled).toBe(true);
      expect(button('Print')).toBeUndefined();
      checkbox('Apples').click();
      checkbox('Carrots').click();
      await settle();
      button('Remove ticked items').click();
      await settle();
      expect(rows()).toEqual(['Bananas']);
      expect(TestBed.inject(UndoService).offer()?.message).toBe('Removed 2 ticked items.');
    });
  });
});
