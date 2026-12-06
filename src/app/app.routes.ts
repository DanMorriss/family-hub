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
    path: 'sharing',
    title: 'Sharing · Meal Planner',
    loadComponent: () => import('./features/sharing/sharing').then((m) => m.Sharing),
  },
  { path: '**', redirectTo: 'planner' },
];
