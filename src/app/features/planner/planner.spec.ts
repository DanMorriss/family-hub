import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { MealPlanStore } from '../../core/meal-plan-store';
import { RecipeStore } from '../../core/recipe-store';
import { Planner } from './planner';

describe('Planner focus', () => {
  let fixture: ComponentFixture<Planner>;
  let plan: MealPlanStore;
  let monday: string;

  beforeEach(async () => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    TestBed.inject(RecipeStore).add({
      name: 'Porridge',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'oats', quantity: 100, unit: 'g', aisle: 'pantry' }],
    });
    plan = TestBed.inject(MealPlanStore);
    monday = plan.days()[0];
    fixture = TestBed.createComponent(Planner);
    await fixture.whenStable();
  });

  const el = (selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLElement>(selector);

  it('moves focus to the planned recipe after picking it, as the Add button is gone', async () => {
    el(`#slot-add-${monday}-breakfast`)!.click();
    await fixture.whenStable();
    el('.picker-list button')!.click();
    await fixture.whenStable();

    expect(plan.slot(monday, 'breakfast')?.servings).toBe(2);
    expect(document.activeElement?.id).toBe(`slot-link-${monday}-breakfast`);
  });

  it('moves focus back to the Add button after removing a meal', async () => {
    el(`#slot-add-${monday}-breakfast`)!.click();
    await fixture.whenStable();
    el('.picker-list button')!.click();
    await fixture.whenStable();

    el(`#slot-link-${monday}-breakfast ~ .slot-actions .link-button`)!.click();
    await fixture.whenStable();

    expect(plan.slot(monday, 'breakfast')).toBeUndefined();
    expect(document.activeElement?.id).toBe(`slot-add-${monday}-breakfast`);
  });
});
