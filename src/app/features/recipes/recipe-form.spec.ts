import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AisleMemory } from '../../core/aisle-memory';
import { RecipeStore } from '../../core/recipe-store';
import { AccountService } from '../../sync/account.service';
import { FakeBackend, provideFakeBackend } from '../../testing/fake-backend';
import { RecipeForm } from './recipe-form';

describe('New recipe: pasting and importing', () => {
  let fixture: ComponentFixture<RecipeForm>;
  let backend: FakeBackend;

  beforeEach(async () => {
    backend = new FakeBackend();
    TestBed.configureTestingModule({
      providers: [provideRouter([{ path: '**', children: [] }]), provideFakeBackend(backend)],
    });
    fixture = TestBed.createComponent(RecipeForm);
    await fixture.whenStable();
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement>(selector: string) => page().querySelector<T>(selector)!;
  const value = (selector: string) => el<HTMLInputElement>(selector).value;

  async function settle(): Promise<void> {
    await fixture.whenStable();
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
  }

  function type(selector: string, text: string): void {
    const input = el<HTMLInputElement | HTMLTextAreaElement>(selector);
    input.value = text;
    input.dispatchEvent(new Event('input'));
  }

  async function signIn(): Promise<void> {
    await TestBed.inject(AccountService).verifyCode('me@example.com', backend.code);
    await settle();
  }

  it('adds a pasted list in place of the empty row and focuses the first', async () => {
    el('#paste-ingredients').click();
    await settle();
    expect(el<HTMLDialogElement>('dialog').open).toBe(true);
    type('#paste-text', 'For the base:\n200g plain flour\n2 eggs');
    await settle();
    expect(el('.paste-preview-title').textContent).toContain('Adds 2 ingredients');

    el<HTMLFormElement>('dialog form').requestSubmit();
    await settle();

    expect(el<HTMLDialogElement>('dialog').open).toBe(false);
    expect(page().querySelectorAll('.ingredient-row').length).toBe(2);
    expect([value('#ing-qty-0'), value('#ing-unit-0'), value('#ing-name-0')]).toEqual([
      '200',
      'g',
      'plain flour',
    ]);
    expect(document.activeElement?.id).toBe('ing-name-0');
    // Adding the list isn't saving the recipe, which has no name yet
    expect(page().querySelector('#name-error')).toBeNull();
  });

  it('asks you to sign in before importing from a link', () => {
    expect(page().textContent).toContain('sign in');
    expect(page().querySelector('#import-url')).toBeNull();
  });

  it('fills the form from a recipe page, then focuses the name to check it', async () => {
    await signIn();
    const fetchSpy = vi.spyOn(window, 'fetch').mockResolvedValue(
      Response.json({
        url: 'https://food.example/dal',
        data: [
          {
            '@type': 'Recipe',
            name: 'Red lentil dal',
            recipeYield: '4',
            recipeIngredient: ['250g red lentils', '1 onion'],
            recipeInstructions: [{ text: 'Rinse.' }, { text: 'Simmer.' }],
          },
        ],
      }),
    );

    type('#import-url', 'food.example/dal');
    el<HTMLFormElement>('.import-form').requestSubmit();
    await settle();

    const [url, init] = fetchSpy.mock.calls[0];
    expect(url).toBe('/api/import-recipe');
    expect(JSON.parse(String(init?.body))).toEqual({ url: 'https://food.example/dal' });
    expect(new Headers(init?.headers).get('authorization')).toBe('Bearer token-for-me@example.com');

    expect(value('#name')).toBe('Red lentil dal');
    expect(value('#servings')).toBe('4');
    expect(value('#ing-name-1')).toBe('onion');
    expect(value('#method')).toBe('Rinse.\nSimmer.');
    expect(page().textContent).toContain('Imported from');
    expect(document.activeElement?.id).toBe('name');
  });

  it('says what went wrong and keeps focus on the address', async () => {
    await signIn();
    vi.spyOn(window, 'fetch').mockResolvedValue(
      Response.json({ error: 'site-refused' }, { status: 502 }),
    );

    type('#import-url', 'https://food.example/blocked');
    el<HTMLFormElement>('.import-form').requestSubmit();
    await settle();

    expect(el('#import-error').textContent).toContain("wouldn't let us read the page");
    expect(el('#import-url').getAttribute('aria-invalid')).toBe('true');
    expect(document.activeElement?.id).toBe('import-url');
    expect(value('#name')).toBe('');
  });

  it('puts pasted ingredients in the aisles the household chose, and remembers a change', async () => {
    const memory = TestBed.inject(AisleMemory);
    memory.remember('oat milk', 'dairy-eggs');
    el('#paste-ingredients').click();
    await settle();
    type('#paste-text', '300ml oat milk\n2 onions\n1 lemon');
    await settle();
    el<HTMLFormElement>('dialog form').requestSubmit();
    await settle();
    expect(value('#ing-aisle-0')).toBe('dairy-eggs');
    expect(value('#ing-aisle-1')).toBe('produce');

    // Lemons are by the drinks in this shop; the onions are left as guessed
    const lemon = el<HTMLSelectElement>('#ing-aisle-2');
    lemon.value = 'drinks';
    lemon.dispatchEvent(new Event('input'));
    type('#name', 'Lemon dal');
    el<HTMLFormElement>('.recipe-form').requestSubmit();
    await settle();

    expect(
      TestBed.inject(RecipeStore)
        .recipes()[0]
        .ingredients.map((i) => i.aisle),
    ).toEqual(['dairy-eggs', 'produce', 'drinks']);
    expect(memory.aisleFor('lemons')).toBe('drinks');
    expect(memory.aisleFor('onion')).toBeNull();
  });

  it("doesn't remember aisles that came with a recipe when it's saved", async () => {
    // Coconut milk with the drinks, as Claude might have put it, where the guess is the cupboard
    const curry = TestBed.inject(RecipeStore).add({
      name: 'Curry',
      servings: 2,
      steps: [],
      ingredients: [{ name: 'coconut milk', quantity: 400, unit: 'ml', aisle: 'drinks' }],
    });
    fixture.componentRef.setInput('recipe', curry);
    await settle();
    expect(value('#ing-aisle-0')).toBe('drinks');
    type('#servings', '4');
    el<HTMLFormElement>('.recipe-form').requestSubmit();
    await settle();

    expect(TestBed.inject(RecipeStore).byId(curry.id)?.servings).toBe(4);
    expect(TestBed.inject(AisleMemory).aisleFor('coconut milk')).toBeNull();
  });
});
