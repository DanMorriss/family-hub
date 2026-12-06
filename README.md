# Meal Planner

Plan a week of meals (Monday–Sunday, breakfast/lunch/dinner) from your own recipes, and get one combined shopping list.

## Run it

```bash
npm install
npm start          # http://localhost:4200
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
```

## Checks

`npm install` turns on the git hooks in `.githooks/`:

- **Before each commit:** formatting (Prettier) and component size (ESLint, 300 lines max).
- **Before each push:** `npm run check`, the same as CI (`.github/workflows/ci.yml`). That's formatting, component size, unused code (knip), the unit, focus and axe accessibility tests in headless Chromium, and the production build with strict templates and size budgets.

Rules for coding agents are in `CLAUDE.md`. `.claude/hooks/guard-git.mjs` stops Claude from skipping the hooks (`--no-verify`), force pushing or switching the hooks off. `.claude/agents/review.md` is a read-only reviewer to run on a diff before pushing; `.github/agents/Review.agent.md` is the same reviewer for Copilot.

## How it works

| Page | What it does |
| --- | --- |
| **Planner** (`/planner`) | 7-day grid. Click **+ Add** on a slot to choose a recipe; change **Serves** to scale it. Copy last week's meals onto an empty week. |
| **Recipes** (`/recipes`) | Add, view, edit and delete recipes. Each ingredient has a quantity, unit, name and supermarket aisle. |
| **Shopping list** (`/shopping-list`) | Everything the week's meals need, combined and grouped by aisle. Tick items off, add extras (bin bags…), copy or print. |

### How ingredients are combined (`src/app/core/ingredient-utils.ts`)

- Names are matched loosely: `Red Onions, diced` and `red onion` are the same item.
- Quantities scale by planned servings ÷ recipe servings.
- Compatible units are added together: g + kg, ml + l + tsp + tbsp + cup (metric cup = 250 ml).
- Weight and volume of the same thing stay as separate lines, because converting between them needs to know the food's density.
- A "to taste" line (no quantity) is dropped when another recipe already needs a measured amount.

## Project layout

```
src/app/
  core/                 data + logic, no UI
    models.ts           Recipe, PlannedMeal, ShoppingItem, units, aisles
    storage.service.ts  the ONLY place that touches localStorage
    recipe-store.ts     recipes (signals)
    meal-plan-store.ts  the plan + which week is showing
    shopping-list.service.ts  builds the list from plan + recipes
    ingredient-utils.ts merging / unit conversion (well tested)
  features/
    planner/            week grid + recipe picker dialog
    recipes/            list, detail, form (Signal Forms)
    shopping/           shopping list
  shared/               week navigation, quantity pipe
```

## Roadmap

1. **Share between devices.** Replace `StorageService` with a synced backend such as Supabase or Firebase, signing in with one shared household login. The stores already route every read and write through that service, so the pages won't need changes.
2. **Easier recipe entry.**
   - Paste a whole ingredients list and have each line split into quantity, unit and name.
   - Import from a recipe website link by reading the structured recipe data most sites publish. This needs a small server because browsers block reading other sites directly.
   - Use AI to tidy up messy pasted recipes. This needs a backend so the API key stays secret.
3. **Nice-to-haves:** remember which aisle each ingredient belongs in, multiple recipes per meal, notes per day, and a "cook mode" with a large font and a screen that stays awake.
