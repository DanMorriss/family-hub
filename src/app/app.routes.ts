import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', pathMatch: 'full', redirectTo: 'planner' },
  {
    path: 'planner',
    title: 'Week planner · Meal Planner',
    loadComponent: () => import('./features/planner/planner').then((m) => m.Planner),
  },
  {
    path: 'recipes',
    title: 'Recipes · Meal Planner',
    loadComponent: () => import('./features/recipes/recipe-list').then((m) => m.RecipeList),
  },
  {
    path: 'recipes/new',
    title: 'New recipe · Meal Planner',
    loadComponent: () => import('./features/recipes/recipe-form').then((m) => m.RecipeForm),
  },
  {
    path: 'recipes/:id',
    title: 'Recipe · Meal Planner',
    loadComponent: () => import('./features/recipes/recipe-detail').then((m) => m.RecipeDetail),
  },
  {
    path: 'recipes/:id/cook',
    title: 'Cooking · Meal Planner',
    loadComponent: () => import('./features/recipes/cook-mode').then((m) => m.CookMode),
  },
  {
    path: 'recipes/:id/edit',
    title: 'Edit recipe · Meal Planner',
    loadComponent: () => import('./features/recipes/recipe-form').then((m) => m.RecipeForm),
  },
  {
    path: 'shopping-list',
    title: 'Shopping list · Meal Planner',
    loadComponent: () => import('./features/shopping/shopping-list').then((m) => m.ShoppingList),
  },
  {
    path: 'todos',
    title: 'Todos · Meal Planner',
    loadComponent: () => import('./features/todos/todos').then((m) => m.Todos),
  },
  {
    path: 'settings',
    title: 'Settings · Meal Planner',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  // Where sign-in emails link back to (sync/backend.ts SIGN_IN_PATH): Settings, which has
  // Sharing. Not a redirect, so the sign-in in the link's # isn't lost on the way.
  {
    path: 'sharing',
    title: 'Settings · Meal Planner',
    loadComponent: () => import('./features/settings/settings').then((m) => m.Settings),
  },
  { path: '**', redirectTo: 'planner' },
];
