import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { DayNotes } from '../../core/day-notes';
import { MealPlanStore } from '../../core/meal-plan-store';
import { RecipeStore } from '../../core/recipe-store';
import { closingSheet } from '../../testing/sheets';
import { Planner } from './planner';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** Several recipes in a meal, and notes on days, used through the planner. */
describe('Planner, more than one recipe and day notes', () => {
  let fixture: ComponentFixture<Planner>;
  let plan: MealPlanStore;
  let size: [number, number];
  let today: string;

  beforeEach(async () => {
    size = [innerWidth, innerHeight];
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const recipes = TestBed.inject(RecipeStore);
    for (const name of ['Curry', 'Rice', 'Naan']) {
      recipes.add({ name, servings: 2, steps: [], ingredients: [] });
    }
    plan = TestBed.inject(MealPlanStore);
    today = plan.today;
    await page.viewport(375, 812);
    fixture = TestBed.createComponent(Planner);
    await settle();
  });

  afterEach(async () => {
    await page.viewport(...size);
  });

  const el = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);
  const all = (selector: string) => [
    ...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLElement>(selector),
  ];
  const button = (within: string, text: string) =>
    all(`${within} button`).find((b) => b.textContent?.trim().startsWith(text));
  const open = (selector: string) => (el(selector) as HTMLDialogElement | null)?.open ?? false;
  const dinner = () => plan.dishes(today, 'dinner').map((d) => d.recipeId);

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await wait(0);
    await fixture.whenStable();
  }

  /** Presses a button that closes a sheet, and waits for it to close and the next to open. */
  async function handOver(press: HTMLElement): Promise<void> {
    await closingSheet(fixture.nativeElement, () => press.click());
    await settle();
  }

  async function pick(name: string): Promise<void> {
    await handOver(button('.picker-list', name)!);
  }

  async function addCurryThenRice(): Promise<void> {
    el(`#slot-add-${today}-dinner`)!.click();
    await settle();
    await pick('Curry');
    el(`#slot-meal-${today}-dinner`)!.click();
    await settle();
    await handOver(button('.meal-sheet', '+ Add another')!);
  }

  it('adds another recipe to a meal from its sheet, and focuses it', async () => {
    await addCurryThenRice();
    expect(open('dialog.meal-sheet')).toBe(false);
    expect(open('dialog.recipe-picker')).toBe(true);
    expect(el('#picker-title')!.textContent).toContain('Add to dinner');
    // Curry is in the meal already
    expect(button('.picker-list', 'Curry')).toBeUndefined();

    await pick('Rice');
    expect(dinner().map((id) => TestBed.inject(RecipeStore).byId(id)?.name)).toEqual([
      'Curry',
      'Rice',
    ]);
    expect(all(`.day [id^="slot-meal-${today}-dinner"]`).map((b) => b.id)).toEqual([
      `slot-meal-${today}-dinner`,
      `slot-meal-${today}-dinner-1`,
    ]);
    expect(document.activeElement?.id).toBe(`slot-meal-${today}-dinner-1`);
    // Still one dinner on the day's tab
    expect(el(`#day-tab-${today}`)!.textContent).toContain('1 meal');
    // The new one starts with its own recipe's servings
    expect(plan.dishes(today, 'dinner')[1].servings).toBe(2);
  });

  it('opens, changes and removes each recipe on its own', async () => {
    await addCurryThenRice();
    await pick('Rice');

    el(`#slot-meal-${today}-dinner-1`)!.click();
    await settle();
    expect(el('#meal-sheet-title')!.textContent).toBe('Rice');
    el('[aria-label="More servings"]')!.click();
    await settle();
    expect(plan.dishes(today, 'dinner').map((d) => d.servings)).toEqual([2, 3]);

    await handOver(button('.meal-sheet', 'Change recipe')!);
    expect(el('#picker-title')!.textContent).toContain('Choose dinner');
    // Curry is the meal's other recipe, so it can't be chosen in Rice's place
    expect(button('.picker-list', 'Curry')).toBeUndefined();
    await pick('Naan');
    expect(plan.dishes(today, 'dinner')[1]).toMatchObject({ servings: 3 });
    expect(document.activeElement?.id).toBe(`slot-meal-${today}-dinner-1`);

    // Removing the first leaves the other, which takes focus
    el(`#slot-meal-${today}-dinner`)!.click();
    await settle();
    button('.meal-sheet', 'Remove')!.click();
    await settle();
    expect(dinner()).toHaveLength(1);
    expect(document.activeElement?.id).toBe(`slot-meal-${today}-dinner`);
    expect(document.activeElement?.textContent).toContain('Naan');
  });

  it('removing the last of three recipes focuses the one before it', async () => {
    const recipes = TestBed.inject(RecipeStore).recipes();
    for (const r of recipes) plan.addDish(today, 'dinner', r.id, 2);
    await settle();
    el(`#slot-meal-${today}-dinner-2`)!.click();
    await settle();
    button('.meal-sheet', 'Remove')!.click();
    await settle();
    expect(dinner()).toHaveLength(2);
    expect(document.activeElement?.id).toBe(`slot-meal-${today}-dinner-1`);
  });

  it('writes, changes and removes a day note, focus coming back to it', async () => {
    const note = () => el(`#note-${today}`)!;
    expect(note().textContent).toContain('Note');
    note().click();
    await settle();
    expect(open('dialog.note-sheet')).toBe(true);
    const field = el('#note-text') as HTMLTextAreaElement;
    expect(field.value).toBe('');
    expect(field.maxLength).toBe(200);

    field.value = 'Eating out';
    field.dispatchEvent(new Event('input'));
    await handOver(button('.note-sheet', 'Save')!);
    expect(TestBed.inject(DayNotes).note(today)).toBe('Eating out');
    expect(open('dialog.note-sheet')).toBe(false);
    expect(note().textContent).toContain('Eating out');
    expect(document.activeElement).toBe(note());

    note().click();
    await settle();
    expect((el('#note-text') as HTMLTextAreaElement).value).toBe('Eating out');
    await handOver(button('.note-sheet', 'Remove note')!);
    expect(TestBed.inject(DayNotes).note(today)).toBe('');
    expect(note().textContent).not.toContain('Eating out');
    expect(document.activeElement).toBe(note());
  });

  it('cancelling a note changes nothing', async () => {
    TestBed.inject(DayNotes).set(today, 'Mum visiting');
    await settle();
    el(`#note-${today}`)!.click();
    await settle();
    const field = el('#note-text') as HTMLTextAreaElement;
    field.value = 'Something else';
    field.dispatchEvent(new Event('input'));
    await handOver(button('.note-sheet', 'Cancel')!);
    expect(TestBed.inject(DayNotes).note(today)).toBe('Mum visiting');
  });
});
