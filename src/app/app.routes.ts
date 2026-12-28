import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'planner' },
  {
    path: 'planner',
    title: 'Week planner · Family Hub',
    loadComponent: () => import('./features/planner/planner').then((m) => m.Planner),
  },
  {
    path: 'recipes',
    title: 'Recipes · Family Hub',
    loadComponent: () => import('./features/recipes/recipe-list').then((m) => m.RecipeList),
  },
  {
    path: 'recipes/new',
    title: 'New recipe · Family Hub',
    loadComponent: () => import('./features/recipes/recipe-form').then((m) => m.RecipeForm),
  },
  {
    path: 'recipes/:id',
    title: 'Recipe · Family Hub',
    loadComponent: () => import('./features/recipes/recipe-detail').then((m) => m.RecipeDetail),
  },
  {
    path: 'recipes/:id/cook',
    title: 'Cooking · Family Hub',
    loadComponent: () => import('./features/recipes/cook-mode').then((m) => m.CookMode),
  },
  {
    path: 'recipes/:id/edit',
    title: 'Edit recipe · Family Hub',
    loadComponent: () => import('./features/recipes/recipe-form').then((m) => m.RecipeForm),
  },
  {
    path: 'shopping-list',
    title: 'Shopping list · Family Hub',
    loadComponent: () => import('./features/shopping/shopping-list').then((m) => m.ShoppingList),
  },
  {
    path: 'todos',
    title: 'Todos · Family Hub',
    loadComponent: () => import('./features/todos/todos').then((m) => m.Todos),
  },
  {
    path: 'days-out',
    title: 'Days out · Family Hub',
    loadComponent: () => import('./features/days-out/days-out').then((m) => m.DaysOut),
  },
  {
    path: 'days-out/:id',
    title: 'Day out · Family Hub',
    loadComponent: () => import('./features/days-out/place-detail').then((m) => m.PlaceDetail),
  },
  {
    path: 'bills',
    title: 'Bills · Family Hub',
    loadComponent: () => import('./features/bills/bills').then((m) => m.Bills),
  },
  {
    path: 'settings',
    title: 'Settings · Family Hub',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  // Where sign-in emails link back to (sync/backend.ts SIGN_IN_PATH): Settings, which has
  // Sharing. Not a redirect, so the sign-in in the link's # isn't lost on the way.
  {
    path: 'sharing',
    title: 'Settings · Family Hub',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  { path: '**', redirectTo: 'planner' },
];
