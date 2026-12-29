import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  input,
  linkedSignal,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { FormField, applyEach, form, min, required, schema, submit } from '@angular/forms/signals';
import { AisleMemory } from '../../core/aisle-memory';
import {
  AISLES,
  AISLE_LABELS,
  Aisle,
  Ingredient,
  Picture,
  Recipe,
  UNITS,
  Unit,
} from '../../core/models';
import { ImportedRecipe } from '../../core/recipe-schema';
import { RecipeStore } from '../../core/recipe-store';
import { Icon } from '../../shared/icon';
import { PictureChoice, PictureField } from '../../shared/picture-field';
import { IngredientPaste } from './ingredient-paste';
import { RecipeImportPanel } from './recipe-import-panel';
import { RecipeTidyPanel } from './recipe-tidy-panel';
import { Tooltip } from '../../shared/tooltip';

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

/**
 * A new row object, never a spread of another row: see "Signal Forms" in CLAUDE.md. It's in the
 * aisle the household has put it in, if anyone has, over what the recipe says.
 */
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

function toRecipe(draft: RecipeDraft, picture: Picture | null): Omit<Recipe, 'id'> {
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
    ...(picture ? { picture } : {}),
  };
}

/**
 * A recipe's fields, blank or filled from `recipe`, saved by the submit button given as its
 * content (with Cancel): on the page for changing one, and in the sheet for adding one, which
 * also offers to fill them in from a link, text or a photo.
 */
@Component({
  selector: 'app-recipe-form',
  imports: [
    Tooltip,
    Icon,
    FormField,
    IngredientPaste,
    PictureField,
    RecipeImportPanel,
    RecipeTidyPanel,
  ],
  templateUrl: './recipe-form.html',
})
export class RecipeForm {
  /** The one being changed; absent for a new one. */
  readonly recipe = input<Recipe>();
  /** Whether the sheet it's in is open: closing it stops a save that's waiting for a picture. */
  readonly open = input(true);
  /** The saved recipe's id. */
  readonly saved = output<string>();

  private readonly store = inject(RecipeStore);
  private readonly memory = inject(AisleMemory);
  private readonly injector = inject(Injector);
  private readonly formEl = viewChild.required<ElementRef<HTMLFormElement>>('formEl');

  protected readonly units = UNITS;
  protected readonly aisles = AISLES;
  protected readonly aisleLabels = AISLE_LABELS;

  /** Resets whenever a different recipe is opened, but not when an aisle is remembered. */
  protected readonly model = linkedSignal(() => {
    const recipe = this.recipe();
    return untracked(() => toDraft(recipe, this.memory));
  });
  protected readonly f = form(this.model, recipeSchema);
  protected readonly picture = linkedSignal<PictureChoice>(() => this.recipe()?.picture ?? null);
  private readonly pictureField = viewChild.required(PictureField);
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
    let id = '';
    const ok = await submit(this.f, async () => {
      const recipe = this.recipe();
      const written = this.model();
      const picture = await this.pictureField().save();
      // It says what's wrong, and has focus; or this has been closed
      if (picture === undefined) return undefined;
      // Remember an aisle someone changed here; not one that came with the recipe, the paste or
      // Claude. "Other" says nothing about where something is.
      for (const i of written.ingredients) {
        if (i.name.trim() && i.aisle !== 'other' && i.aisle !== i.startingAisle) {
          this.memory.remember(i.name, i.aisle);
        }
      }
      const draft = toRecipe(written, picture);
      if (recipe) this.store.update({ ...draft, id: recipe.id });
      id = recipe?.id ?? this.store.add(draft).id;
      return undefined;
    });
    // Once it has finished submitting, as this closes the sheet
    if (id) this.saved.emit(id);
    else if (!ok) this.focusAfterRender('[aria-invalid="true"]');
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
