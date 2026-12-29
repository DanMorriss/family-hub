import { ComponentFixture, TestBed } from '@angular/core/testing';
import { LocalRecords } from '../../core/local-records';
import { ShoppingListService } from '../../core/shopping-list.service';
import { AddItem } from './add-item';

describe('Adding an item, with suggestions', () => {
  let fixture: ComponentFixture<AddItem>;
  let list: ShoppingListService;

  beforeEach(async () => {
    list = TestBed.inject(ShoppingListService);
    list.addManual('Milk', 'dairy-eggs');
    list.addManual('Mince', 'meat-fish');
    fixture = TestBed.createComponent(AddItem);
    await fixture.whenStable();
    box().focus();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const box = () => page().querySelector<HTMLInputElement>('#extra-name')!;
  const aisle = () => page().querySelector<HTMLSelectElement>('#extra-aisle')!;
  const options = () => [...page().querySelectorAll<HTMLElement>('[role=option]')];
  const names = () => options().map((o) => o.querySelector('.suggestion-name')!.textContent);
  const active = () => {
    const id = box().getAttribute('aria-activedescendant');
    return id && document.getElementById(id)?.querySelector('.suggestion-name')?.textContent;
  };

  async function type(text: string): Promise<void> {
    box().value = text;
    box().dispatchEvent(new Event('input', { bubbles: true }));
    await fixture.whenStable();
  }

  /** Presses a key, giving back whether it did something other than what the box does with it. */
  async function press(key: string): Promise<boolean> {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
    box().dispatchEvent(event);
    await fixture.whenStable();
    return event.defaultPrevented;
  }

  async function add(): Promise<void> {
    page().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await fixture.whenStable();
  }

  it('shows suggestions as you type, and none before', async () => {
    expect(options()).toEqual([]);
    expect(box().getAttribute('aria-expanded')).toBe('false');
    await type('mi');
    expect(names()).toEqual(['Milk', 'Mince']);
    expect(box().getAttribute('aria-expanded')).toBe('true');
    expect(page().querySelector('[aria-live]')!.textContent).toBe('2 suggestions');
    expect(options()[0].textContent).toContain('Dairy & eggs, on the list');
    await type('mix');
    expect(options()).toEqual([]);
  });

  it('chooses with the arrow keys and Enter, setting the aisle, then adds', async () => {
    await type('2 mi');
    // With none chosen, Enter is left to add what was typed
    expect(await press('Enter')).toBe(false);
    await press('ArrowDown');
    expect(active()).toBe('Milk');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(active()).toBe('Milk');
    await press('ArrowUp');
    expect(active()).toBe('Mince');
    expect(await press('Enter')).toBe(true);
    expect(box().value).toBe('2 Mince');
    expect(aisle().value).toBe('meat-fish');
    expect(options()).toEqual([]);
    expect(document.activeElement).toBe(box());

    await add();
    // Said here, as the page behind the sheet can't be; and ready for the next one
    await vi.waitFor(() =>
      expect(page().querySelector('.added')!.textContent).toBe('Added 2 Mince.'),
    );
    expect(box().value).toBe('');
    expect(document.activeElement).toBe(box());
    expect(list.items()).toContainEqual(
      expect.objectContaining({ name: 'Mince', quantity: 2, aisle: 'meat-fish' }),
    );
    // Its aisle isn't left for whatever comes next
    expect(aisle().value).toBe('other');
  });

  it('chooses with a tap, focus staying in the box', async () => {
    await type('mil');
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    options()[0].dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    options()[0].click();
    await fixture.whenStable();
    expect(box().value).toBe('Milk');
    expect(aisle().value).toBe('dairy-eggs');
    expect(document.activeElement).toBe(box());
  });

  it('stays on the same suggestion when a sync changes them, or on none if it goes', async () => {
    await type('mi');
    await press('ArrowDown');
    await press('ArrowDown');
    expect(active()).toBe('Mince');
    // Mince is now the most added, so it moves up
    list.addManual('Mince', 'meat-fish');
    await fixture.whenStable();
    expect(names()).toEqual(['Mince', 'Milk']);
    expect(active()).toBe('Mince');
    TestBed.inject(LocalRecords)
      .all()
      .forEach((c) => c.clear());
    await fixture.whenStable();
    expect(box().hasAttribute('aria-activedescendant')).toBe(false);
    expect(await press('Enter')).toBe(false);
  });

  it('closes on Escape and on leaving the box', async () => {
    await type('mi');
    expect(await press('Escape')).toBe(true);
    expect(options()).toEqual([]);
    expect(box().value).toBe('mi');
    await type('mil');
    expect(names()).toEqual(['Milk']);
    aisle().focus();
    await fixture.whenStable();
    expect(options()).toEqual([]);
  });

  it('keeps an aisle you select yourself, and drops a suggestion’s once it is typed over', async () => {
    const select = async (value: string) => {
      aisle().value = value;
      for (const type of ['input', 'change']) {
        aisle().dispatchEvent(new Event(type, { bubbles: true }));
      }
      await fixture.whenStable();
    };
    await select('bakery');
    await type('mil');
    options()[0].click();
    await fixture.whenStable();
    expect(aisle().value).toBe('dairy-eggs');
    // The same thing, however it's written
    await type('2 milk');
    expect(aisle().value).toBe('dairy-eggs');
    await type('Milk chocolate');
    expect(aisle().value).toBe('bakery');

    // Changed after choosing: it's added there, and the next one starts there
    await type('mil');
    options()[0].click();
    await fixture.whenStable();
    await select('drinks');
    await add();
    expect(list.items().filter((i) => i.name === 'Milk')).toMatchObject([
      { aisle: 'drinks' },
      { aisle: 'drinks' },
    ]);
    expect(aisle().value).toBe('drinks');
  });
});
