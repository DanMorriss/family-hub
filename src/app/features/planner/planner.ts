import { DatePipe } from '@angular/common';
import { Component, Injector, afterNextRender, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { addDays } from '../../core/date-utils';
import { MealPlanStore } from '../../core/meal-plan-store';
import { MEAL_LABELS, MEAL_TYPES, MealType } from '../../core/models';
import { RecipeStore } from '../../core/recipe-store';
import { WeekNav } from '../../shared/week-nav';
import { RecipePicker, SlotTarget } from './recipe-picker';

@Component({
  selector: 'app-planner',
  imports: [DatePipe, RouterLink, WeekNav, RecipePicker],
  templateUrl: './planner.html',
  styleUrl: './planner.css',
})
export class Planner {
  protected readonly plan = inject(MealPlanStore);
  protected readonly recipes = inject(RecipeStore);
  protected readonly mealTypes = MEAL_TYPES;
  protected readonly mealLabels = MEAL_LABELS;
  protected readonly pickerTarget = signal<SlotTarget | null>(null);
  private readonly injector = inject(Injector);
  protected readonly weekEnd = computed(() => addDays(this.plan.weekStart(), 6));

  protected openPicker(date: string, meal: MealType): void {
    this.pickerTarget.set({ date, meal });
  }

  protected onPicked(recipeId: string): void {
    const target = this.pickerTarget();
    const recipe = this.recipes.byId(recipeId);
    if (target && recipe) {
      this.plan.setMeal(target.date, target.meal, recipeId, recipe.servings);
      // The "Add" button that opened the picker is gone, so focus the recipe that replaced it.
      this.focusAfterRender(`slot-link-${target.date}-${target.meal}`);
    }
    this.pickerTarget.set(null);
  }

  protected removeMeal(date: string, meal: MealType): void {
    this.plan.removeMeal(date, meal);
    this.focusAfterRender(`slot-add-${date}-${meal}`);
  }

  private focusAfterRender(id: string): void {
    afterNextRender(() => document.getElementById(id)?.focus(), { injector: this.injector });
  }

  protected onServingsChange(date: string, meal: MealType, value: string): void {
    this.plan.setServings(date, meal, Number(value));
  }
}
