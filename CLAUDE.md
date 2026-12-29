# Family Hub

A household helper: recipes, a Monday–Sunday meal plan with any number of meals a day, one combined shopping list, and the family's tasks (`todo` in the code, the saved records and the page's address, from their first name). Once called Meal Planner: the localStorage keys keep that name (`meal-planner:`), as renaming them would lose what's saved on each device. Angular 22, zoneless, signals and Signal Forms, plain CSS. Data lives on the device (localStorage) and syncs between a household's devices through Supabase once someone signs in. Tests run in a real browser (Vitest with Playwright).

These rules apply wherever Claude runs: on any machine, in the cloud or on a phone. Keep anything true of only one machine out of this file.

## Commands

Node is pinned in `.nvmrc`. CI (`.github/workflows/ci.yml`) runs these, and all must pass:

```sh
npm ci                                        # also turns on the git hooks (npm run prepare)
npx playwright install chromium               # for the tests
npm run format:check                          # npm run format to fix
npm run lint                                  # component and stylesheet size
npm run unused                                # exports and dependencies nothing uses
npm run test:api                              # the Vercel Function in api/: types and tests in Node
npx ng test --watch=false --no-progress       # unit, focus and axe tests in Chromium
npm run build
npm run check                                 # all of the above, in that order
```

The compiler fails on unused locals and parameters and on template type errors, and the build on its budgets (500 kB initial, 4 kB per component's styles).

## Safety checks

- **Git hooks** (`.githooks/`, turned on by `npm install`): `pre-commit` runs formatting and component and stylesheet size; `pre-push` runs `npm run check`, everything CI runs. A failing check stops the commit or push.
- **Never skip them.** No `--no-verify`, no force push, and don't change `core.hooksPath`. `.claude/hooks/guard-git.mjs` blocks these for Claude; fix what fails instead. If a check is wrong, fix the check in its own change and say why.
- Don't weaken a check to get past it: no raising budgets or the 300-line limit, no `eslint-disable`, no skipped or `.only` tests, no turning off axe rules. Split the code instead.

## Where things are

- **Code:** `src/app/core/` is data and logic (models, stores, the ingredient merging in `ingredient-utils.ts`); `src/app/shared/` is what several features use and must not import from a feature; each folder in `src/app/features/` is a page.
- **Storage:** `core/storage.service.ts` is the only thing that touches localStorage, and `core/picture-files.ts` the only thing that touches IndexedDB, which holds the pictures. Stores keep their data in `SyncedCollection`s (`core/local-records.ts`): change data with `put` and `remove`, never by writing storage directly, or the change won't sync.
- **Sync:** `src/app/sync/`. Only `supabase-backend.ts` imports `@supabase/supabase-js`, and only through the lazy `BACKEND` token, so it stays out of the first download. The server side is `supabase/schema.sql`; change it and the app together. A new kind of record goes in `RECORD_KINDS` and `push_records()` together, and the owner must run the schema in Supabase before the app deploys: an older server refuses a kind it doesn't list. Tests use `testing/fake-backend.ts`, never a real project.
- **Pictures:** a recipe or place keeps only a `Picture` (id and size); the file is on the device and in the household's private Supabase Storage bucket. Add one with `shared/picture-field.ts` and show it with `shared/picture-view.ts`. `sync/picture-sync.ts` sends, fetches and tidies them: a new kind of record with a picture must be added to its `used()`.
- **Secrets:** none in the repo, ever. The Supabase address and publishable key (public by design) are in `sync/supabase-project.ts`, read by the app and `api/`. `.env*` and `.vercel/` are ignored, as `vercel env pull` writes the Anthropic key and the Supabase secret key there.
- **Headers:** `vercel.json` sets a Content-Security-Policy: scripts only from the site, connections only to it and the Supabase project, and pictures only from it, the app itself (`blob:`, for the household's) and OpenStreetMap's map server (`days-out/map-tiles.ts`, whose usage policy it must keep to). Something new that loads from or talks to another address must be added there, or the browser blocks it. Don't add inline scripts.
- **Server functions:** `api/` holds Vercel Functions (`import-recipe.ts` fetches a recipe page, `tidy-recipe.ts` asks Claude to read text or a photo, `inbound-email.ts` is Postmark's webhook for providers' emails, `email-address.ts` gives an adult the household's address for them, `find-place.ts` looks places up on OpenStreetMap, whose usage policy it must keep to), with what they share in `api/_lib/` (not served: the sign-in check, Supabase calls, the Claude client, JSON replies and `ApiError`), tested in `api-tests/` with Node's test runner. Tests stand in for Supabase and Claude; never call the real API from them. The Anthropic key lives only in Vercel's environment as `ANTHROPIC_API_KEY`, and the Supabase secret key (which can do anything) as `SUPABASE_SECRET_KEY`, used only by `inbound-email.ts` to call `receive_bill_email()` and `add_bill_email_reading()`: never in the repo or the app. The webhook must keep refusing anyone without `INBOUND_EMAIL_SECRET`. Keep them to syntax Node can run directly (no enums or parameter properties), and to fetching and calling APIs: parsing belongs in `src/app/core/`, where the browser tests cover it. A function that fetches a URL someone gives it must keep refusing private addresses, other ports and unsigned-in callers.
- **Roadmap:** the end of `README.md`.

## Reuse before you write

Before adding a component, style or helper, look for one: `shared/week-nav.ts`, `shared/quantity.pipe.ts`, `shared/icon.ts` (icons in buttons), `shared/tooltip.ts` (names an icon-only button, never `title`), `shared/sheet.ts` (dialogs), `shared/spring.ts` (motion), `shared/undo.ts` (undo instead of confirming), `core/date-utils.ts`, `core/ingredient-utils.ts` (`formatQuantity`, `normalizeName`), and the global classes in `src/styles/` (in parts, imported in order by `src/styles.css`: `.button`, `.button.primary`, `.link-button`, `.panel`, `.notice`, `.empty-state`, `.field`, `.visually-hidden`). Colours there are variables with a dark-mode set: use them, and `--on-primary` for text on `--primary`, never a fixed colour such as `#fff`. When something nearly exists, extend it. On writing the second copy of anything over a few lines, extract it in the same change.

## Angular and TypeScript

- Standalone components only. Don't set `standalone: true` or `changeDetection: OnPush`: both are the default in Angular 22.
- `input()`, `output()`, `model()` for two-way binding, and `viewChild()`, never the decorators. `inject()`, never constructor injection. `host: {}`, never `@HostBinding` or `@HostListener`.
- `@Service()` for new singletons, rather than `@Injectable({ providedIn: 'root' })`.
- Signals for state, `computed()` for what's derived, `linkedSignal()` for state that follows another source, and `set` or `update`, never `mutate`.
- Signal Forms (`@angular/forms/signals`) for forms.
- `@if`, `@for`, `@switch`; `[class]` and `[style]`, never `ngClass`, `ngStyle` or `CommonModule`. Keep logic out of templates, and don't assume globals such as `new Date()` are there.
- Lazy-load feature routes. Use `NgOptimizedImage` for static images.
- Strict TypeScript, no `any` (use `unknown`), and small components with one job. `npm run lint` fails a file in `src/app` over 300 lines of code, and a stylesheet in `src` over 300 lines of CSS (`tools/css-size.mjs`): split it rather than raising the limit.
- Inline templates for small components. Paths to external files are relative to the component.

## Accessibility

It must pass axe and meet WCAG AA: focus management, contrast, ARIA and visible labels. Dialogs are a native `<dialog>` (which traps focus and closes on Escape) with the `appSheet` directive: call its `open()` and `dismiss()`, not `showModal()` and `close()`. On phones that makes them sheets from the bottom that can be dragged away. Anything that moves must have a plain fade under `prefers-reduced-motion`. When something opens, closes or disappears, say where focus goes, and test it (see `features/planner/planner.spec.ts`). `src/app/a11y.spec.ts` runs axe over every page and state: add a case for each new page or state.

## Before pushing or raising a PR

Check the diff, not only that it works:

1. **Duplication:** does this repeat something that exists? Search for it.
2. **Leftovers:** anything now unused, including exports only their own test uses (`npm run unused`).
3. **The rules above,** and no build warnings.
4. **Look at it:** for a visual change, run the app and look at it, at desktop and phone width. Tests don't see layout.
5. **Docs in the same change:** update `README.md` if behaviour or the roadmap changed.
6. **Review:** for anything non-trivial, run the `review` agent (`.claude/agents/review.md`) on the diff and fix what it finds.

## Pull requests

- One batch of work, one branch off the latest `main`, one PR. Don't stack PRs.
- Don't merge: the owner merges. Once a PR is handed over, don't add to it; put follow-ups on a new branch.
- Describe it for a reviewer: summary, what changed, testing and known issues.

## Things that have caught us out

- **Signal Forms:** array rows are tracked by a hidden symbol on each object, which spreading copies, so a new row made with `{...otherRow}` shares its identity (NG01904): copy named fields instead. Closing a form inside its submission action leaves it stuck submitting.
- **Focus after render:** an element that's about to appear isn't there yet when the click handler runs; focus it in `afterNextRender`, as the planner and recipe form do.
- **Dates:** plans are stored as local `yyyy-mm-dd` strings (`core/date-utils.ts`), never `Date` or UTC ISO strings, so a day never shifts with the time zone.
- **Searching on a Mac:** `git grep -E` there doesn't understand `\s` or `\b`, so a pattern can find nothing without saying so. Use `[[:space:]]`.
