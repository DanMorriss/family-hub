import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from './app';
import { routes } from './app.routes';
import { RecipeStore } from './core/recipe-store';

describe('Main navigation', () => {
  let fixture: ComponentFixture<App>;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding())],
    });
    fixture = TestBed.createComponent(App);
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const links = (nav: string) => [
    ...page().querySelectorAll<HTMLAnchorElement>(`nav[aria-label="${nav}"] a`),
  ];
  const link = (nav: string, name: string) =>
    links(nav).find((a) => a.textContent.trim().startsWith(name))!;
  /** The links marked as where you are, as "name: aria-current". */
  const current = (nav: string) =>
    links(nav)
      .filter((a) => a.ariaCurrent)
      .map((a) => `${a.textContent.trim()}: ${a.ariaCurrent}`);

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }

  it('has Planner and Recipes as tabs under Meals', async () => {
    await visit('/planner');
    expect(links('Main').map((a) => a.getAttribute('href'))).toEqual([
      '/planner',
      '/shopping-list',
      '/todos',
      '/days-out',
      '/bills',
    ]);
    expect(links('Meals').map((a) => a.textContent.trim())).toEqual(['Planner', 'Recipes']);
    expect(current('Main')).toEqual(['Meals: page']);
    expect(current('Meals')).toEqual(['Planner: page']);
  });

  it('moves between them, keeping Meals marked and moving focus to the heading', async () => {
    await visit('/planner');
    link('Meals', 'Recipes').click();
    await vi.waitFor(() => expect(document.activeElement?.textContent).toBe('Recipes'));
    expect(document.activeElement?.tagName).toBe('H1');
    expect(current('Main')).toEqual(['Meals: true']);
    expect(current('Meals')).toEqual(['Recipes: page']);

    link('Main', 'Meals').click();
    await vi.waitFor(() => expect(current('Meals')).toEqual(['Planner: page']));
  });

  it('shows them whatever the address ends with', async () => {
    await visit('/recipes?from=home#top');
    expect(current('Meals')).toEqual(['Recipes: page']);
  });

  it('leaves them off a recipe, which has its own way back, with Meals still marked', async () => {
    const { id } = TestBed.inject(RecipeStore).add({
      name: 'Soup',
      servings: 2,
      steps: [],
      ingredients: [],
    });
    await visit(`/recipes/${id}`);
    expect(links('Meals')).toEqual([]);
    expect(current('Main')).toEqual(['Meals: true']);
  });

  it('leaves them off other sections, and marks Settings on its own', async () => {
    await visit('/todos');
    expect(links('Meals')).toEqual([]);
    expect(current('Main')).toEqual(['Tasks: page']);

    await visit('/sharing');
    expect(current('Main')).toEqual([]);
    const settings = page().querySelector('.settings-link')!;
    expect(settings.ariaCurrent).toBe('page');
  });
});
