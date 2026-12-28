import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, applyEach, form, min, required, schema, submit } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { AisleMemory } from '../../core/aisle-memory';
import { AISLES, AISLE_LABELS, Aisle, Ingredient, Recipe, UNITS, Unit } from '../../core/models';
import { ImportedRecipe } from '../../core/recipe-schema';
import { RecipeStore } from '../../core/recipe-store';
import { Icon } from '../../shared/icon';
import { IngredientPaste } from './ingredient-paste';
import { RecipeImportPanel } from './recipe-import-panel';
import { RecipeTidyPanel } from './recipe-tidy-panel';

interface IngredientDraft {
  quantity: number | null;
  unit: Unit | '';
  name: string;
  aisle: Aisle;
  /** The aisle it came with, so saving can tell whether someone changed it here. No field. */
  startingAisle: Aisle;
}

interface RecipeDraft {
  name: string;
  servings: number;
  ingredients: IngredientDraft[];
  method: string;
  source: string;
}

const blankIngredient = (): IngredientDraft => ({
  quantity: null,
  unit: '',
  name: '',
  aisle: 'other',
  startingAisle: 'other',
});

const recipeSchema = schema<RecipeDraft>((p) => {
  required(p.name, { message: 'Give the recipe a name.' });
  required(p.servings, { message: 'Enter how many people it serves.' });
  min(p.servings, 1, { message: 'It must serve at least 1.' });
  applyEach(p.ingredients, (i) => {
    required(i.name, { message: 'Enter what the ingredient is.' });
    min(i.quantity, 0, { message: "Quantity can't be negative." });
  });
});

/** A new row object, never a spread of another row: see "Signal Forms" in CLAUDE.md. */
/** In the aisle the household has put it in, if anyone has, over what the recipe says. */
function toRow(i: Ingredient, memory: AisleMemory): IngredientDraft {
  const aisle = memory.aisleFor(i.name) ?? i.aisle;
  return { quantity: i.quantity, unit: i.unit ?? '', name: i.name, aisle, startingAisle: aisle };
}

function toDraft(recipe: Recipe | undefined, memory: AisleMemory): RecipeDraft {
  if (!recipe) {
    return { name: '', servings: 2, ingredients: [blankIngredient()], method: '', source: '' };
  }
  return {
    name: recipe.name,
    servings: recipe.servings,
    ingredients: recipe.ingredients.map((i) => toRow(i, memory)),
    method: recipe.steps.join('\n'),
    source: recipe.source ?? '',
  };
}

function toRecipe(draft: RecipeDraft): Omit<Recipe, 'id'> {
  return {
    name: draft.name.trim(),
    servings: draft.servings,
    ingredients: draft.ingredients
      .filter((i) => i.name.trim())
      .map((i) => ({
        name: i.name.trim(),
        quantity: i.quantity,
        unit: i.unit || null,
        aisle: i.aisle,
      })),
    steps: draft.method
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean),
    ...(draft.source ? { source: draft.source } : {}),
  };
}

@Component({
  selector: 'app-recipe-form',
  imports: [Icon, FormField, RouterLink, IngredientPaste, RecipeImportPanel, RecipeTidyPanel],
  templateUrl: './recipe-form.html',
})
export class RecipeForm {
  /** Set from the route on /recipes/:id/edit; absent on /recipes/new. */
  readonly id = input<string>();

  private readonly store = inject(RecipeStore);
  private readonly memory = inject(AisleMemory);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly formEl = viewChild.required<ElementRef<HTMLFormElement>>('formEl');

  protected readonly units = UNITS;
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;

  protected readonly existing = computed(() => {
    const id = this.id();
    return id ? this.store.byId(id) : undefined;
  });
  protected readonly notFound = computed(() => !!this.id() && !this.existing());

  /** Resets whenever a different recipe is opened, but not when an aisle is remembered. */
  protected readonly model = linkedSignal(() => {
    const recipe = this.existing();
    return untracked(() => toDraft(recipe, this.memory));
  });
  protected readonly f = form(this.model, recipeSchema);
  protected readonly announcement = signal('');

  protected addIngredient(): void {
    this.model.update((m) => ({ ...m, ingredients: [...m.ingredients, blankIngredient()] }));
    const index = this.model().ingredients.length - 1;
    this.focusAfterRender(`#ing-name-${index}`);
  }

  /** Adds pasted ingredients in place of any empty rows, and moves focus to the first. */
  protected addIngredients(items: Ingredient[]): void {
    const rows = items.map((i) => toRow(i, this.memory));
    const kept = this.model().ingredients.filter((i) => i.name.trim() || i.quantity !== null);
    this.model.update((m) => ({ ...m, ingredients: [...kept, ...rows] }));
    this.announcement.set(
      `Added ${rows.length} ${rows.length === 1 ? 'ingredient' : 'ingredients'}.`,
    );
    this.focusAfterRender(`#ing-name-${kept.length}`);
  }

  /** Fills the form from an imported recipe, for checking before it's saved. */
  protected fillFrom(recipe: ImportedRecipe): void {
    this.model.update((m) => ({
      name: recipe.name,
      servings: recipe.servings ?? m.servings,
      ingredients: recipe.ingredients.length
        ? recipe.ingredients.map((i) => toRow(i, this.memory))
        : [blankIngredient()],
      method: recipe.steps.join('\n'),
      source: recipe.source,
    }));
    this.announcement.set(
      `Imported ${recipe.name || 'the recipe'} with ${recipe.ingredients.length} ingredients. Check the ingredients and aisles, then save.`,
    );
    this.focusAfterRender('#name');
  }

  protected removeIngredient(index: number): void {
    this.model.update((m) => ({ ...m, ingredients: m.ingredients.filter((_, i) => i !== index) }));
    const remaining = this.model().ingredients.length;
    this.focusAfterRender(
      remaining ? `#ing-name-${Math.min(index, remaining - 1)}` : '#add-ingredient',
    );
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    const ok = await submit(this.f, async () => {
      // Remember an aisle someone changed here; not one that came with the recipe, the paste or
      // Claude. "Other" says nothing about where something is.
      for (const i of this.model().ingredients) {
        if (i.name.trim() && i.aisle !== 'other' && i.aisle !== i.startingAisle) {
          this.memory.remember(i.name, i.aisle);
        }
      }
      const draft = toRecipe(this.model());
      const existing = this.existing();
      const id = existing
        ? (this.store.update({ ...draft, id: existing.id }), existing.id)
        : this.store.add(draft).id;
      await this.router.navigate(['/recipes', id]);
      return undefined;
    });
    if (!ok) this.focusAfterRender('[aria-invalid="true"]');
  }

  private focusAfterRender(selector: string): void {
    afterNextRender(
      () => this.formEl().nativeElement.querySelector<HTMLElement>(selector)?.focus(),
      {
        injector: this.injector,
      },
    );
  }
}
