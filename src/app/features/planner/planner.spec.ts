import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { page } from 'vitest/browser';
import { addDays, shortDate } from '../../core/date-utils';
import { MealPlanStore } from '../../core/meal-plan-store';
import { RecipeStore } from '../../core/recipe-store';
import { REDUCED_MOTION } from '../../shared/media';
import { touch } from '../../testing/pointer';
import { closingSheet } from '../../testing/sheets';
import { Planner } from './planner';

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

describe('Planner', () => {
  let fixture: ComponentFixture<Planner>;
  let plan: MealPlanStore;
  let size: [number, number];

  async function render(width: number): Promise<void> {
    await page.viewport(width, 812);
    // The page can take a moment to take the new size on a busy machine
    await vi.waitFor(() => expect([innerWidth, innerHeight]).toEqual([width, 812]), {
      timeout: 10_000,
    });
    fixture = TestBed.createComponent(Planner);
    await fixture.whenStable();
  }

  beforeEach(() => {
    size = [innerWidth, innerHeight];
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const recipes = TestBed.inject(RecipeStore);
    for (const name of ['Porridge', 'Pancakes']) {
      recipes.add({ name, servings: 2, steps: [], ingredients: [] });
    }
    plan = TestBed.inject(MealPlanStore);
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
    all(`${within} button`).find((b) => b.textContent?.trim().startsWith(text))!;
  const selectedTab = () => el('[role=tab][aria-selected=true]')?.id;
  const tab = (day: string) => `day-tab-${day}`;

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

  /** Plans the first recipe for today through the picker, as a person would. */
  async function planPorridge(): Promise<string> {
    el(`#add-meal-${plan.today}`)!.click();
    await settle();
    await handOver(button('.picker-list', 'Porridge'));
    return `meal-${plan.today}-0`;
  }

  describe('on a phone', () => {
    beforeEach(() => render(375));

    it('shows today, with the other days out of reach until chosen', () => {
      expect(selectedTab()).toBe(tab(plan.today));
      const shown = all('.day:not([inert])');
      expect(shown.map((d) => d.id)).toEqual([`day-${plan.today}-panel`]);
      expect(el(`#day-${plan.today}-panel`)!.getAttribute('role')).toBe('tabpanel');
    });

    it('shows Monday for any other week', async () => {
      plan.nextWeek();
      await settle();
      expect(selectedTab()).toBe(tab(plan.days()[0]));
    });

    it('moves between days with the arrow keys, Home and End', async () => {
      const days = plan.days();
      const press = async (key: string) => {
        document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await settle();
      };
      el(`#${tab(plan.today)}`)!.focus();
      await press('Home');
      expect(selectedTab()).toBe(tab(days[0]));
      expect(document.activeElement?.id).toBe(tab(days[0]));
      await press('ArrowRight');
      expect(selectedTab()).toBe(tab(days[1]));
      await press('End');
      await press('ArrowRight');
      expect(selectedTab()).toBe(tab(days[0]));
      expect(document.activeElement?.id).toBe(tab(days[0]));
      // One tab stop for the row
      expect(all('[role=tab][tabindex="0"]').length).toBe(1);
    });

    it('says which days have meals', async () => {
      await planPorridge();
      expect(el(`#${tab(plan.today)}`)!.textContent).toContain('1 meal');
      const other = plan.days().find((d) => d !== plan.today)!;
      expect(el(`#${tab(other)}`)!.textContent).toContain('nothing planned');
    });

    /** Sends a finger's event, `time` ms in, at (dx, dy) px from a point near the day's top. */
    function finger(type: string, dx = 0, dy = 0, time = 0): void {
      const target = el('.week-window')!;
      const box = target.getBoundingClientRect();
      target.dispatchEvent(
        touch(type, time, {
          clientX: box.left + box.width / 2 + dx,
          clientY: box.top + 60 + dy,
        }),
      );
    }

    /** Swipes the day by `dx` px, sideways or not, like a finger flicking in `ms`. */
    async function swipe(dx: number, dy = 0, ms = 80): Promise<void> {
      finger('pointerdown');
      for (let i = 1; i <= 5; i++) {
        finger('pointermove', (dx * i) / 5, (dy * i) / 5, (ms * i) / 5);
      }
      finger('pointerup', dx, dy, ms);
      await settle();
    }

    /** Where the row of days is on screen, in px. */
    const rowX = () => new DOMMatrix(getComputedStyle(el('.week-grid')!).transform).m41;
    const step = () =>
      el(`#day-${plan.days()[1]}-panel`)!.offsetLeft -
      el(`#day-${plan.days()[0]}-panel`)!.offsetLeft;

    async function goTo(index: number): Promise<void> {
      el(`#${tab(plan.days()[index])}`)!.click();
      await settle();
      await vi.waitFor(() => expect(rowX()).toBeCloseTo(-index * step(), 0), {
        timeout: 10_000,
      });
    }

    it("keeps the days off to the side out of the page's width", () => {
      // In the app's page margin, which holds the room for focus outlines and the card's shadow
      const host = fixture.nativeElement as HTMLElement;
      host.classList.add('container');
      host.style.display = 'block';
      expect(document.documentElement.scrollWidth).toBeLessThanOrEqual(innerWidth);
    });

    it('swipes to the next or previous day, and no further than the week', async () => {
      const days = plan.days();
      await goTo(0);
      await swipe(-120);
      expect(selectedTab()).toBe(tab(days[1]));
      await swipe(120);
      expect(selectedTab()).toBe(tab(days[0]));
      await swipe(150);
      expect(selectedTab()).toBe(tab(days[0]));
    });

    it('leaves a slow, short drag or an up-and-down swipe alone', async () => {
      const days = plan.days();
      await goTo(3);
      await swipe(-60, 0, 600);
      expect(selectedTab()).toBe(tab(days[3]));
      await swipe(-30, 200);
      expect(selectedTab()).toBe(tab(days[3]));
    });

    it('moves focus to the new day when a swipe leaves the focused one behind', async () => {
      await planPorridge();
      const days = plan.days();
      const from = days.indexOf(plan.today);
      const to = from > 0 ? from - 1 : from + 1;
      await swipe(from > 0 ? 120 : -120);
      expect(selectedTab()).toBe(tab(days[to]));
      expect(document.activeElement?.id).toBe(tab(days[to]));
    });

    it('stops a slide where it is caught, without tapping what is under the finger', async () => {
      // From Sunday, so there's a slide whatever day it is today. A slow machine can finish one
      // before the finger lands, so slide back and forth until one is caught on its way.
      await goTo(6);
      for (let tries = 0; tries < 5; tries++) {
        const to = tries % 2 ? 6 : 0;
        el(`#${tab(plan.days()[to])}`)!.click();
        await settle();
        if (Math.abs(rowX() - -to * step()) > 1) break;
      }
      // Still moving: caught before another frame
      finger('pointerdown');
      finger('pointerup');
      el(`#add-meal-${plan.days()[1]}`)!.click();
      await settle();
      expect(el('dialog.recipe-picker')!.hasAttribute('open')).toBe(false);
    });

    it('shows another week in place, rather than sliding across it', async () => {
      await goTo(3);
      plan.nextWeek();
      await settle();
      expect(selectedTab()).toBe(tab(plan.days()[0]));
      expect(rowX()).toBe(0);
    });

    it('lets go of a swipe if the screen becomes wide in the middle of it', async () => {
      await goTo(3);
      finger('pointerdown');
      finger('pointermove', -40);
      await page.viewport(1024, 812);
      await vi.waitFor(() => expect(el('[role=tablist]')).toBeNull(), { timeout: 10_000 });
      finger('pointermove', -80);
      finger('pointerup', -80);
      await settle();
      expect(el('.week-grid')!.style.transform).toBe('');
    });

    it('changes day without sliding when motion is reduced', async () => {
      const real = matchMedia.bind(window);
      vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
        query === REDUCED_MOTION ? ({ matches: true } as MediaQueryList) : real(query),
      );
      const days = plan.days();
      el(`#${tab(days[2])}`)!.click();
      await settle();
      expect(rowX()).toBeCloseTo(-2 * step(), 0);
      await swipe(-80, 0, 400);
      expect(selectedTab()).toBe(tab(days[3]));
    });
  });

  describe('meal sheet', () => {
    beforeEach(() => render(375));

    const dialog = () => el('dialog.meal-sheet') as HTMLDialogElement;

    it('opens from a planned meal and changes its servings', async () => {
      const meal = await planPorridge();
      expect(document.activeElement?.id).toBe(meal);

      el(`#${meal}`)!.click();
      await settle();
      expect(dialog().open).toBe(true);
      expect(dialog().textContent).toContain('Porridge');

      el('[aria-label="More servings"]')!.click();
      await settle();
      expect(plan.dishes(plan.today)[0]?.servings).toBe(3);
      expect((el('#meal-servings') as HTMLInputElement).value).toBe('3');

      const field = el('#meal-servings') as HTMLInputElement;
      field.value = '0';
      field.dispatchEvent(new Event('change'));
      await settle();
      expect(plan.dishes(plan.today)[0]?.servings).toBe(3);
      expect(field.value).toBe('3');

      await handOver(el('.meal-sheet-done')!);
      expect(dialog().open).toBe(false);
      expect(document.activeElement?.id).toBe(meal);
    });

    it('changes the recipe through the picker, keeping the servings and the focus', async () => {
      const meal = await planPorridge();
      plan.setServings(plan.dishes(plan.today)[0]!.id, 5);
      el(`#${meal}`)!.click();
      await settle();

      await handOver(button('.meal-sheet', 'Change recipe'));
      expect(dialog().open).toBe(false);
      expect(el('dialog.recipe-picker')).not.toBeNull();
      expect((el('dialog.recipe-picker') as HTMLDialogElement).open).toBe(true);

      await handOver(button('.picker-list', 'Pancakes'));
      const planned = plan.dishes(plan.today)[0];
      expect(TestBed.inject(RecipeStore).byId(planned!.recipeId)?.name).toBe('Pancakes');
      expect(planned?.servings).toBe(5);
      expect(document.activeElement?.id).toBe(meal);
    });

    it('removes the meal and moves focus to the Add button when it was the only one', async () => {
      const meal = await planPorridge();
      el(`#${meal}`)!.click();
      await settle();

      await handOver(button('.meal-sheet', 'Remove'));

      expect(plan.dishes(plan.today)[0]).toBeUndefined();
      expect(dialog().open).toBe(false);
      expect(document.activeElement?.id).toBe(`add-meal-${plan.today}`);
    });
  });

  describe('changing week', () => {
    beforeEach(() => render(375));

    const heading = () => el('h1')!.textContent;
    const nav = (text: string) =>
      all('app-week-nav button').find((b) => b.textContent?.includes(text));

    it('shows the week as the heading, saying the new one when it changes', async () => {
      const week = (start: string) => `${shortDate(start)} – ${shortDate(addDays(start, 6))}`;
      expect(heading()).toBe(`Meal plan, ${week(plan.thisWeek)}`);
      expect(el('.week p')!.textContent).toBe('This week');
      expect(nav('This week')).toBeUndefined();

      const next = nav('Next week')!;
      next.focus();
      next.click();
      await settle();
      const nextWeek = addDays(plan.thisWeek, 7);
      expect(heading()).toBe(`Meal plan, ${week(nextWeek)}`);
      expect(el('app-week-nav [aria-live]')!.textContent).toBe(`Next week, ${week(nextWeek)}`);
      expect(document.activeElement).toBe(next);
      next.click();
      await settle();
      expect(el('.week p')!.textContent).toMatch(/^In 2 weeks/);

      // Back again: the button goes, so the heading takes focus
      nav('This week')!.click();
      await settle();
      expect(plan.isThisWeek()).toBe(true);
      expect(nav('This week')).toBeUndefined();
      expect(document.activeElement).toBe(el('h1'));
      expect(el('app-week-nav [aria-live]')!.textContent).toBe('');
      nav('Previous week')!.click();
      await settle();
      expect(el('.week p')!.textContent).toBe('Last week');
    });

    /** The week leaving, as a copy that can't be used. */
    const leaving = () => all('.slide-window > .slide-copy');
    const week = () => el('.slide-window > :first-child')!;
    const at = (target: HTMLElement) => new DOMMatrix(getComputedStyle(target).transform).m41;
    /** Where the week showing is on its way from and to, sideways. */
    const journey = (target: HTMLElement) =>
      (target.getAnimations().at(-1)!.effect as KeyframeEffect)
        .getKeyframes()
        .map(({ transform }) => new DOMMatrix(String(transform)).m41);

    /** Holds every animation where it starts, so nothing depends on how fast the machine is. */
    function hold(): Animation[] {
      const real = Element.prototype.animate;
      const held: Animation[] = [];
      vi.spyOn(Element.prototype, 'animate').mockImplementation(function (this: Element, ...args) {
        const animation = real.apply(this, args);
        animation.pause();
        held.push(animation);
        return animation;
      });
      onTestFinished(() => void vi.restoreAllMocks());
      return held;
    }

    async function press(text: string): Promise<void> {
      nav(text)!.click();
      await settle();
    }

    it('slides the old week out one side as the new one comes in from the other', async () => {
      const held = hold();
      const across = week().offsetWidth + 16;
      await press('Next week');
      expect(leaving().length).toBe(1);
      expect(leaving()[0].inert).toBe(true);
      expect(leaving()[0].querySelector('[id]')).toBeNull();
      expect(journey(week())).toEqual([across, 0]);
      expect(journey(leaving()[0])).toEqual([0, -across]);
      // The heading, a short way
      expect(journey(el('.week')!)).toEqual([24, 0]);

      const finish = async () => {
        held.splice(0).forEach((animation) => animation.finish());
        await vi.waitFor(() => expect(all('.slide-copy')).toEqual([]));
        expect(el('.slide-window')!.style.minHeight).toBe('');
      };
      await finish();

      // Back to this week, from a later one: the other way
      await press('This week');
      expect(journey(week())).toEqual([-across, 0]);
      expect(journey(leaving()[0])).toEqual([0, across]);
      await finish();
    });

    it('carries on from where it is when pressed again on the way', async () => {
      const held = hold();
      const across = week().offsetWidth + 16;
      await press('Next week');
      held.forEach((animation) => (animation.currentTime = 80));
      const x = at(week());
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(across);

      await press('Next week');
      expect(leaving().length).toBe(2);
      expect(at(week())).toBeCloseTo(x + across, 0);

      // Turned round: the week that comes back is the one that was leaving, not another of it
      const last = at(week());
      await press('Previous week');
      expect(leaving().length).toBe(1);
      expect(at(leaving()[0])).toBeCloseTo(last, 0);
      expect(at(week())).toBeCloseTo(last - across, 0);
    });

    it('only fades the new week in when motion is reduced', async () => {
      const real = matchMedia.bind(window);
      vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
        query === REDUCED_MOTION ? ({ matches: true } as MediaQueryList) : real(query),
      );
      onTestFinished(() => void vi.restoreAllMocks());
      nav('Next week')!.click();
      await settle();
      expect(all('.slide-copy')).toEqual([]);
      const [first] = (week().getAnimations()[0].effect as KeyframeEffect).getKeyframes();
      expect(first['opacity']).toBe('0');
      expect(first['transform']).toBeUndefined();
    });

    it('gives the year of a week in another one', async () => {
      plan.weekStart.set(addDays(plan.thisWeek, 7 * 60));
      await settle();
      const year = plan.weekStart().slice(0, 4);
      expect(el('.week p')!.textContent).toBe(`In 60 weeks, ${year}`);
    });

    it("offers last week's meals on an empty week, focus going to the day's first", async () => {
      expect(el('.copy-week')).toBeNull();
      const [porridge] = TestBed.inject(RecipeStore).recipes();
      plan.addDish(addDays(plan.today, -7), porridge.id, 2);
      await settle();
      el(`#day-${plan.today}-panel .copy-week`)!.click();
      await settle();
      expect(plan.dishes(plan.today)).toHaveLength(1);
      expect(el('.copy-week')).toBeNull();
      expect(document.activeElement?.id).toBe(`meal-${plan.today}-0`);
      expect(all('[aria-live]').map((e) => e.textContent)).toContain("Copied last week's meals.");
    });

    it("focuses the day's Add button if last week had nothing that day", async () => {
      const [porridge] = TestBed.inject(RecipeStore).recipes();
      const other = plan.days().find((d) => d !== plan.today)!;
      plan.addDish(addDays(other, -7), porridge.id, 2);
      await settle();
      el(`#day-${plan.today}-panel .copy-week`)!.click();
      await settle();
      expect(document.activeElement?.id).toBe(`add-meal-${plan.today}`);
    });
  });

  describe('on a wider screen', () => {
    beforeEach(() => render(1024));

    it("offers last week's meals once, on today", async () => {
      const [porridge] = TestBed.inject(RecipeStore).recipes();
      plan.addDish(addDays(plan.today, -7), porridge.id, 2);
      await settle();
      expect(all('.copy-week').length).toBe(1);
      expect(el(`#day-${plan.today}-panel .copy-week`)).not.toBeNull();
    });

    it('shows the whole week, with no day tabs', () => {
      expect(el('[role=tablist]')).toBeNull();
      expect(all('.day:not([inert])').length).toBe(7);
      expect(el('.week-grid')!.style.transform).toBe('');
    });
  });
});
