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

| Page                                 | What it does                                                                                                                                                      |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Planner** (`/planner`)             | 7-day grid. Click **+ Add** on a slot to choose a recipe; change **Serves** to scale it. Copy last week's meals onto an empty week.                               |
| **Recipes** (`/recipes`)             | Add, view, edit and delete recipes. Each ingredient has a quantity, unit, name and supermarket aisle.                                                             |
| **Shopping list** (`/shopping-list`) | Everything the week's meals need, combined and grouped by aisle. Tick items off, add extras (bin bags…), copy or print.                                           |
| **Sharing** (`/sharing`)             | Sign in with an emailed code or link, then start a household or join one with its code. Recipes, the plan, ticks and extras then sync between everyone's devices. |

### How ingredients are combined (`src/app/core/ingredient-utils.ts`)

- Names are matched loosely: `Red Onions, diced` and `red onion` are the same item.
- Quantities scale by planned servings ÷ recipe servings.
- Compatible units are added together: g + kg, ml + l + tsp + tbsp + cup (metric cup = 250 ml).
- Weight and volume of the same thing stay as separate lines, because converting between them needs to know the food's density.
- A "to taste" line (no quantity) is dropped when another recipe already needs a measured amount.

### How sharing works (`src/app/sync/`, `supabase/schema.sql`)

- The app always works from this device's copy, so it works offline. Without signing in, nothing leaves the device.
- Each recipe, planned meal, tick and extra is a record with `updatedAt` and, once deleted, `deletedAt` (deletions are kept so other devices learn of them). The newest change to a record wins.
- A sync fetches what the household changed since the last one, then sends what changed here. It runs a moment after each change, when the app comes back online or into view, and when Supabase Realtime says another device changed something.
- Supabase holds one `records` table, with row-level security so each person sees only their household. `supabase-js` loads only on a device that has signed in.

### Setting up Supabase

1. Create a free project (an EU region), open the SQL editor and run `supabase/schema.sql`.
2. **Authentication → URL configuration:** set the Site URL to the Vercel address, and add it and `http://localhost:4200/sharing` as redirect URLs.
3. **Authentication → Emails → Magic Link:** include `{{ .Token }}` (the code) as well as `{{ .ConfirmationURL }}` (the link).
4. Supabase's own email only reaches the project's team, a few an hour. To sign in anyone else, set up custom SMTP (Resend's free plan works).
5. Put the Project URL and the publishable key in `src/app/sync/backend.ts`. Both are public by design; never put the secret key in the app.

## Project layout

```
src/app/
  core/                 data + logic, no UI
    models.ts           Recipe, PlannedMeal, ShoppingItem, units, aisles
    storage.service.ts  the ONLY place that touches localStorage
    synced-collection.ts  records with change times, deletions and what's unsent
    local-records.ts    the device's copy of every collection
    recipe-store.ts     recipes (signals)
    meal-plan-store.ts  the plan + which week is showing
    shopping-list.service.ts  builds the list from plan + recipes
    ingredient-utils.ts merging / unit conversion (well tested)
  features/
    planner/            week grid + recipe picker dialog
    recipes/            list, detail, form (Signal Forms)
    shopping/           shopping list
    sharing/            sign in, start or join a household
  sync/                 the Supabase backend, sync rounds, account state
  testing/              fake backend and server for tests
  shared/               week navigation, quantity pipe
```

## Roadmap

1. **Easier recipe entry.**
   - Paste a whole ingredients list and have each line split into quantity, unit and name.
   - Import from a recipe website link by reading the structured recipe data most sites publish. This needs a small server because browsers block reading other sites directly.
   - Use AI to tidy up messy pasted recipes. This needs a backend so the API key stays secret.
2. **Nice-to-haves:** remember which aisle each ingredient belongs in, multiple recipes per meal, notes per day, and a "cook mode" with a large font and a screen that stays awake.
