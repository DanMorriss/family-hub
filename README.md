# Family Hub

A helper for the whole household: plan a week of meals (Monday–Sunday, as many a day as you like) from your own recipes, get one combined shopping list for every week, keep the family's tasks in one place, see what the household's bills cost and what needs paying, and remember days out and how they were. It began as Meal Planner; what's saved on each device still uses that name (`meal-planner:` in localStorage), so nothing is lost.

## Run it

```bash
npm install
npm start          # http://localhost:4200
npm test           # unit tests (Vitest)
npm run build      # production build in dist/
```

## Checks

`npm install` turns on the git hooks in `.githooks/`:

- **Before each commit:** formatting (Prettier), and component and stylesheet size (300 lines max: ESLint and `tools/css-size.mjs`).
- **Before each push:** `npm run check`, the same as CI (`.github/workflows/ci.yml`). That's formatting, component and stylesheet size, unused code (knip), the unit, focus and axe accessibility tests in headless Chromium, and the production build with strict templates and size budgets.

Rules for coding agents are in `CLAUDE.md`. `.claude/hooks/guard-git.mjs` stops Claude from skipping the hooks (`--no-verify`), force pushing or switching the hooks off. `.claude/agents/review.md` is a read-only reviewer to run on a diff before pushing; `.github/agents/Review.agent.md` is the same reviewer for Copilot.

## How it works

| Page                                          | What it does                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Planner** (`/planner`)                      | 7-day grid; on a phone, one day at a time with Mon–Sun tabs, opening on today. Click **+ Add meal** on a day to choose a recipe, as many times as you like; click a planned meal for its servings, to add its ingredients to the shopping list, to change it or remove it. Each day can have a note ("Eating out"). The week's date is the heading, with arrows either side to change week, and **This week** to come back. An empty week offers **Copy last week's meals** in the day. |
| **Recipes** (`/recipes`)                      | Add, view, edit and delete recipes; tap anywhere on a card to open one. Each ingredient has a quantity, unit, name and supermarket aisle. **Add to shopping list** adds its ingredients without planning it. Give it a picture. Start a new one from a recipe website's link, or paste a whole ingredients list. **Cook** shows it a step at a time, in large type.                                                                                                                     |
| **Shopping list** (`/shopping-list`)          | One list for every week: what's been added from meals on the planner and from recipes, combined and grouped by aisle. Tick items off as you shop, move an item to the aisle it's really in, edit it, add anything else (bin bags…), remove any item, copy.                                                                                                                                                                                                                              |
| **Tasks** (`/todos`)                          | The household's tasks, in categories. Anyone can add one, give it to someone in the family or no one, mark it important, and tick it off. Filter by who, category, important or a search; drag tasks and categories into order.                                                                                                                                                                                                                                                         |
| **Days out** (`/days-out`)                    | Places the household has been, with a star rating and comments for each visit, and places it wants to go, each with a picture if you like. Search them, see them on a map, find the nearest to a town, a postcode or where you are, and filter by type, rating, a rainy day or free.                                                                                                                                                                                                    |
| **Bills** (`/bills`, adults only)             | The household's bills, subscriptions and renewals, by category. What needs paying, renewing or notice given soon; what it all costs a month and a year, and how that's changed; what goes out before payday.                                                                                                                                                                                                                                                                            |
| **Settings** (cog in the header, `/settings`) | The family (who tasks can be given to), task categories, and **Sharing**: sign in with an emailed code or link, then start a household or join one with its code. Recipes, the plan, ticks, extras and tasks then sync between everyone's devices.                                                                                                                                                                                                                                      |

### How ingredients are combined (`src/app/core/ingredient-utils.ts`)

- Names are matched loosely: `Red Onions, diced` and `red onion` are the same item.
- Quantities scale by planned servings ÷ recipe servings.
- Compatible units are added together: g + kg, ml + l + tsp + tbsp + cup (metric cup = 250 ml).
- Weight and volume of the same thing stay as separate lines, because converting between them needs to know the food's density.
- A "to taste" line (no quantity) is dropped when another recipe already needs a measured amount.
- Things the shop sells whole (plain counts, cloves, tins, packs, bunches, slices) are rounded up to buy, with what's needed alongside: "onions 2 (1.5 needed)". Weights, volumes, spoons, cups and pinches stay exact (`core/buy-amount.ts`). Recipes keep their exact amounts.

### Choosing what goes on the list

- **Planning a meal doesn't add its ingredients.** Click a planned recipe on the planner and its sheet has **Add ingredients to the shopping list**, which opens a sheet of its ingredients for the servings planned, each ticked (`shared/ingredients-sheet.ts`): untick what you have, and **Add 5 items** puts the rest on. Any already on the list, from another recipe or added by hand, are asked about one by one under **On the list already**, showing what's there ("2 on the list", or "ticked off" once bought), and unticked: tick one to add this recipe's amount to it (`onListBesides()` in `core/shopping-list.service.ts`). One not added is kept apart from those you have (`notAdded`, beside `leftOut`), and goes on after all if nothing else on the list has it any more, such as when the other recipe is taken off. An older version of the app ignores `notAdded` and adds them. Once added, the recipe's sheet says so, with **Change ingredients**, which remembers what was left out, and **Take off the list**. Focus goes back to the recipe on the planner when the ingredients sheet closes, or to **Add ingredients** when **Take off the list** goes.
- **From a recipe,** without planning it: **Add to shopping list**, on each recipe and its card, opens the same sheet, for the servings the recipe is written for, with Undo. The list shows these under **Added from recipes**, where each can be taken off. It's kept as an `extra` record with its own copy of the ingredients chosen (`AddedRecipe` in `core/models.ts`), so editing or deleting the recipe later doesn't change the list, and the server needs no change. An older version of the app shows it as an extra with the recipe's name.
- Each planned recipe remembers this (`onList` in `core/models.ts`, changed with `setOnList()` in `core/meal-plan-store.ts`), and the ingredients left out (`leftOut`, by `normalizeName`, set with `chooseIngredients()`), so it syncs with the plan. An older version of the app ignores `leftOut` and lists them all. A recipe planned before this choice has no `onList` and stays on the list. Copying last week, or changing a meal's recipe, plans them off the list, as planning them anew does.
- **Until every phone is updated,** a phone with an older version shows every planned recipe on its list, and a recipe planned on such a phone has no `onList`, so it shows on the list everywhere.

### One list for every week

- **What's on it:** ingredients added from meals planned for this week or later, from recipes on their own, and extras, whenever they were added (`core/shopping-needs.ts`). Meals from weeks gone by drop off, and their sheet on the planner doesn't offer to add them.
- **Ticks** (`core/shopping-ticks.ts`) record what they bought: whose ingredients, and for how many servings. Add another recipe or raise the servings afterwards, and the row comes back with only what's still needed; unticking takes back only the latest tick. A ticked item stays at the bottom of its aisle until the week it was ticked in is over. Ticks from when the list was split by week cover all of that item for their week. An older version of the app doesn't read the new ones, so until a phone is updated it shows those items unticked.
- An ingredient not added because the same was on the list already (`notAdded`) doesn't come back when that meal's week is over, or when it's bought and removed: it was bought for both.

### In the shop

- **Removing:** every item has **Remove**, whether it came from a recipe or was added by hand, and **Remove ticked items** takes off everything ticked. Undo is offered in place of asking first, and takes focus. An extra still to buy is deleted; a ticked one is marked, as below, so it still counts as bought. A recipe's item stays off until something added later needs more of it; it's kept as a tick marked `removed`, covering what was taken off (`remove()` and `restore()` in `core/shopping-ticks.ts`), so it syncs with no change to the server. An older version of the app still shows such an item.
- **Ticked items sink** to the bottom of their aisle, so what's left keeps shrinking; unticking brings them back up. Rows glide to their new place on a spring (`shared/flip.ts`), or fade there with Reduce Motion on. Focus stays on the checkbox you ticked, and a screen reader is told where it went.
- **Move** puts an item in another aisle, and it stays there: in every recipe, on every phone in the household. `core/aisle-memory.ts` keeps the aisle per ingredient (by `normalizeName`, so "Red onions, diced" and "red onion" share one) and syncs it. Changing an aisle on the recipe form is remembered the same way, and pasted, imported and tidied ingredients start in the remembered aisle before the guess. Focus returns to the item's Move button in its new place.
- **Adding something else:** the green plus at the top opens a sheet (`features/shopping/add-item-sheet.ts`) for things that aren't in a recipe. It stays open, saying what was added, with focus back in the box for the next one, until **Done**.
- **Suggestions:** typing in that sheet suggests up to four things that have been on the list before (`core/item-suggestions.ts`): extras, the ingredients of recipes added to it, and anything someone has set an aisle for. Names that start with what's typed come first, then the most often added, each with its aisle and whether it's on the list already. Choosing one, by tap or with the arrow keys and Enter, fills in the item and the aisle it was in last, ready to **Add**. An amount typed first is kept ("3 tins chop"). The aisle goes back to what it was for the next item, unless you select one yourself. There's nothing new to store: it all comes from what's saved and synced already, so an extra removed before it was ticked is suggested only if it had an aisle. The suggestions open above the box, as a phone's keyboard covers what's below, or below it on a screen too short for that.
- **Edit** changes an item's name and amount in a sheet (`features/shopping/item-editor.ts`), as one line such as "2 tins chopped tomatoes". An amount is read only when the text starts with one the recipe parser keeps as written (so "7up", "A loaf of bread" and "2 pints milk" stay as typed); the add item sheet reads amounts the same way. An extra is changed in place. A recipe's item is taken off the list as **Remove** does, and an extra put in its place, in the same aisle and ticked as it was, so it no longer follows the recipes (`edit()` in `core/shopping-list.service.ts`). Undo is offered, and focus goes to the item's Edit button. An older version of the app shows an extra without its amount.
- **Icon buttons:** Move, Edit and Remove on each item, and Copy list, Untick all and Remove ticked items at the top, are icons (see Icon buttons, under Look and feel).
- **Keep screen on:** while the list is open the phone won't dim and lock (Screen Wake Lock API, `shared/wake-lock.ts`), taken again whenever the page comes back into view. The switch is remembered per device, on by default, and left out where the browser can't do it.

### Several meals in a day, and day notes

- **Several meals in a day:** each day is one list, with no breakfast, lunch and dinner. **+ Add meal**, always at the foot of the day, opens the picker without the recipes already planned that day. Each meal has its own sheet, servings and Change and Remove. The shopping list adds up those whose ingredients have been added. Copying last week fills this week's empty days, and deleting a recipe takes it out of every day it's in.
- How they're stored (`core/meal-plan-store.ts`): each meal added is a `dish` record with the id `date|dinner|<random>`, so two phones adding to a day at once both keep theirs. Days were once split into breakfast, lunch and dinner, with each one's first recipe a `meal` record with the id `date|meal`: those stay as they are and show in that order, before any added since, and copying a week keeps each one's kind and id, so two phones copying at once agree. New ones say `dinner` only so that an older version of the app still on a phone shows them, under Dinner (one from before a meal could have several recipes doesn't know `dish` records, and won't).
- **Day notes:** **+ Note** under a day's name opens a sheet to write a line or two (up to 200 characters); the note then shows there in italics, and tapping it changes or removes it (`core/day-notes.ts`, `features/planner/note-sheet.ts`). Notes sync as their own kind of record, `note`, one per date.

### Tasks

- **A task** has a title, and optionally a body, notes and links (a web address with an optional label; `https://` is added if it's left off). It shows when it was added and last changed; ticking it off records when it was done. It can be given to someone in the family, or to no one.
- **Sections:** each category is a panel, in the order the household puts them, with Uncategorised last. Important tasks sit at the top of their category, then everything else. Ticked-off tasks go to a **Completed** group, shown only with **Show completed** on; otherwise ticking one off hides it, with Undo, and focus moves to the next task.
- **Collapsing and clearing up:** tap a category's heading to collapse it to just its name and count, or open it again; each device remembers which are collapsed. **Delete completed**, beside **Show completed**, removes every ticked-off task at once, with Undo rather than "Are you sure?".
- **Filters** (`features/todos/todo-filters.ts`): search (title, body, notes and links; in the page's header), who it's for (or not assigned), category, and important only. They're remembered on each device, as each person filters for themselves. Filtered, only categories with something to show appear.
- **Order:** drag a task by its handle to move it within its group (important, or everything else) in its category; categories are dragged the same way in Settings or the Tasks page's **Categories** sheet. With a keyboard, focus the handle and press the up and down arrow keys. `shared/reorder.ts` does the dragging, with the rest sliding out of the way and everything gliding to its place (`shared/flip.ts`).
- **How they're stored:** tasks, categories and family members are records of their own kinds (`todo`, as tasks were first called and the code still calls them, `category`, `person`) and sync like everything else. Order is a number per record (`core/rank.ts`): moving one gives it a number between its new neighbours', so only that record changes and two phones reordering at once both keep their move. Removing a category moves its tasks to Uncategorised, and removing a person leaves their tasks for anyone; Undo puts both back.
- **Family** members are names, not accounts: children or anyone else can be given a task without signing in.

### Days out

- **A place** (`core/days-out-models.ts`) has a name, and optionally a town or area, website, location, type, whether it's indoors, what's there (parking, toilets, food, pushchairs, dogs), how long to allow and notes. Everyone in the household sees and changes them.
- **A visit** has a date, 1 to 5 stars from the family as a whole, and optionally comments, what the day cost and whether you'd go again. A place shows its visits' average. One with no visits is **Want to go**.
- **The list** (`core/days-out.ts`) is best rated first, then places to go. Search looks at names, areas, addresses, types, notes and comments. **Good for a rainy day** is anywhere with an indoors, and **Free** goes by the last visit that noted a cost. The filters stay while the app is open, but aren't saved.
- **Near a town or postcode**, or **Near me now** (the device asks first), puts the nearest first, in miles as the crow flies; places with no location go last. Where you are isn't saved or sent anywhere.
- **On the map** (`features/days-out/places-map.ts`), each place with a location is a pin with its rating, or **Go** if it's somewhere to go. Choosing one shows its card below. The filters apply, and looking near somewhere opens the map there with the nearest five in view. It's drawn by [Leaflet](https://leafletjs.com), downloaded only when a map is first opened.
- **Putting a pin on the map** (`pin-picker.ts`), from a place's sheet, gives a location to somewhere with no address, or moves one that's not quite right (keeping its address if it's within a quarter of a mile). The map moves under a pin that stays in the middle. It works without signing in.
- **The map's pictures** come from OpenStreetMap's own server, straight to the device, so it sees the device's internet address and which area is being looked at. Its [usage policy](https://operations.osmfoundation.org/policies/tiles/) asks for the credit to stay in view and for the site's address to be sent, and rules out fetching ahead or for offline use: keep to it. The address is in `map-tiles.ts`; changing it means changing `img-src` in `vercel.json` too.
- **Finding a place** fills in its name, area and location. `api/find-place.ts` asks OpenStreetMap's Nominatim, for signed-in members of a household only, and `core/found-place.ts` reads the answer. It only runs on Vercel. Its [usage policy](https://operations.osmfoundation.org/policies/nominatim/) allows one request a second for the whole app and no searching as someone types, and asks for a credit (`osm-credit.ts`) and for answers to be remembered: keep to it. The limit and the memory are per running copy of the function, which is plenty for one household. To move to another Nominatim server without a new version, set `PLACE_SEARCH_URL` in Vercel to its search address.
- **How they're stored:** `place` and `visit` records, so two phones adding visits at once both keep theirs. Run `supabase/schema.sql` before deploying this version, or they won't sync.

### Bills

- **A bill** (`core/bill-models.ts`) has what it's for, the provider, a category (from suggestions or the household's own), the amount, how often, when it's next due, and how it's paid: direct debit, standing order, card taken automatically, or by hand. Optionally: the account's web page, phone and reference number; the contract's start and end, minimum term, notice period and exit fee; whose it is, and which account or card pays it; notes. Amounts are kept in pence. The category and the account are each chosen from a list of those already used (the categories with the suggestions), whose last option, **New category…** or **New account or card…**, shows a box to type one (`features/bills/choice-field.ts`).
- **How often:** weekly, every few weeks (2 to 52), monthly, every few months (2 to 24), every 3 months or yearly. Every few is kept as `everyWeeks` on a weekly bill or `everyMonths` on a monthly one, each read only with its own frequency (`core/bill-schedule.ts` counts its due days and its cost a month); every 3 or 12 months is saved as every 3 months or yearly. For a bill paid by the month, the form and the bill's row say which day it falls on: "Monthly, on the 15th", or "on the 31st (or the last day)" when a shorter month moves it. An older version of the app reads every few weeks or months as every one, until every phone is updated; if it changes such a bill's frequency, the count is left for the frequency it was for.
- **Due dates** (`core/bill-schedule.ts`) are counted from a day it's due, both ways: a bill on the 31st falls on the 30th or 28th in shorter months. A bill with a contract start isn't due before it. Editing a bill keeps that day unless its due day or frequency changes; then the times it was due before the change aren't asked about.
- **Paid or not:** a bill taken automatically counts as paid on its due day. One paid by hand shows **Needs paying** from 3 days before it's due until someone ticks it off, for up to 90 days back, though not for days before it was added.
- **Linked tasks:** **Add as a task** makes one such as "Pay Water £42.00 by 9 Dec", for the bill's person. Everyone sees tasks, so it leaves out the account number. Ticking off the task, or the payment, ticks off the other; a task ticked off on a child's device marks the payment paid at an adult's next sync. A done task can then be deleted and the payment stays paid.
- **Prices:** changing a bill's amount asks from when, and keeps the old price, so the sheet shows each price with its change. A bill whose amount varies (energy) records what each payment actually was.
- **Renewals** (`features/bills/bill-renewal.ts`): a bill with a contract end, or a yearly one, shows when it renews in its sheet. A renewal quote goes in there, with the day it starts, and sits next to the price now, such as "+£112.00 (+21%) on £540.00 now", in the sheet and in **Needs attention**. Accepting it, in the sheet or in **Needs attention**, sets the new price from that day and runs the contract a minimum term, or a year, from the renewal; Undo puts back the price, contract end and quote, keeping anything else changed since. **Shop around** adds a task such as "Shop around for Car insurance before 21 Dec", by the notice deadline if that's still ahead and comes first, for the bill's person; once it's on the task list the offer goes.
- **Switching provider:** changing a bill's provider asks from when, and keeps the one before with its dates, so the sheet lists them, such as "Admiral to 1 Nov 2025" and "Aviva since 1 Nov 2025". The bill keeps its payments and prices, and any quote from the old provider is dropped.
- **The page:** bills by category, A to Z, with each category's monthly cost; categories can be renamed. Beside them (above them on a phone): **Needs attention** (bills to pay by hand, renewals within 4 weeks and notice deadlines within a week, `core/bill-summary.ts`), **What goes out** (a month and a year, the change since a year ago, the biggest rises, and a bar for each category), and **Until payday**, from the last payday to the next. Payday is the household's: a day of the month, or the last working day, moved back to the Friday when it falls on a weekend.
- **Adults only:** each member of a household is an adult or a child (`household_members.adult`). Whoever starts a household is an adult; whoever joins is a child until an adult changes that under Sharing in Settings, where joining warns that it deletes the bills on that device. No one can stop being an adult themselves, so there's always one; when the last one leaves, whoever has been in the household longest becomes one. Each sync hears from the server whether the device is an adult's, so a change made on another phone shows at the next sync. The server sends bill records (`bill`, `bill-payment`, `bill-setting`, `bill-email`) only to adults and drops any a child sends, and a child's device clears any it has (`ADULT_KINDS` in `core/synced-collection.ts`). Without signing in, the bills are just this device's.

### Bill emails

- **The address:** each household has its own address for providers' emails, such as `abc123+9f2c…@inbound.postmarkapp.com`, which only its adults see: **Show the address** under **Emails** on the bills page, there before any bill is (`api/email-address.ts`). The part after the `+` is the household's secret token, kept in a table of its own (`household_email_tokens`) that only the server's functions read. **Get a new address** gives a new token, and the old address stops working: for when it's been passed on, or someone has left. People forward their providers' emails there with a mail filter (Gmail) or rule (Outlook's _Redirect to_, which keeps the sender); the page explains how. The app never gets into anyone's inbox. Gmail's confirmation code for a new forwarding address shows up under **Emails** too.
- **Arriving:** Postmark receives the mail and passes each email to `api/inbound-email.ts`, which stores it for the household as a `bill-email` record (`receive_bill_email()` in the schema), then asks Claude what it says: who it's from, a one-line summary, what it asks for (a renewal quote, a price change, a payment due or failed, a contract ending), and any amounts and dates. The app reads that answer with `core/bill-email.ts`. An email someone forwards by hand counts as from its original sender. Emails keep their text (up to 24 kB) or, without any, their HTML, stripped down (up to 32 kB), and no attachments. A year after arriving, the server deletes them; anyone can delete one sooner, with Undo.
- **Filed under bills by sender:** a bill remembers who its emails come from (`senders`): a domain such as `aviva.co.uk`, or a whole address at a domain anyone can have, such as `gmail.com`. Every email from a sender goes under the same bill (a domain covers its subdomains, such as `mail.aviva.co.uk`, and the most specific sender wins), and an email from a sender no bill has is a **New sender**, with **Set up a new bill from this email**, filled in from what it says, or a bill to file it under. A bill's sheet lists its emails, and the senders filed there, each of which can be stopped.
- **The Emails panel** on the bills page lists those not yet dealt with, newest first, flagged with what they ask for (Renewal quote, Price change, Payment due, Payment problem, Contract ending, Needs action, or Not a bill). Opening one shows the summary, the email (its web addresses as links), and the changes it suggests to its bill, each made only when someone chooses: a renewal quote, a new price from a day, a contract end, or what a bill that varies came to. **Done** takes it off the list.
- **Limits:** the server keeps at most 100 emails a day for a household, each at most 40 kB, and has Claude read at most 30, so a flood can't run up costs. It keeps 1 MB of emails a household in all, deleting the oldest first, and none past a year; deleted emails are forgotten after 90 days. Each reading costs a penny or two of API use.
- **Known issue:** the sender is taken from the email as it arrives; whether the provider really sent it (SPF, DKIM) isn't checked, so a forged email can be filed under a bill. Nothing is changed until someone chooses a suggestion, so check one that looks wrong.

### Setting up bill emails

1. Run `supabase/schema.sql` again in Supabase, before deploying: it adds the email tokens' table and the functions the server uses.
2. In Supabase, **Project Settings → API Keys**, create a secret key (`sb_secret_…`; an older project's `service_role` key works too). It can do anything, so it goes only into Vercel.
3. Make a free [Postmark](https://postmarkapp.com) account and a server. Under its **Default Inbound Stream → Settings**, copy the inbound address (`…@inbound.postmarkapp.com`), and set the webhook to `https://postmark:<a long random password>@<the site>/api/inbound-email`. The free plan takes 100 emails a month.
4. In the Vercel project's environment variables (Production and Preview): `POSTMARK_INBOUND_ADDRESS` (the inbound address), `INBOUND_EMAIL_SECRET` (the password in the webhook, 16 characters or more), `SUPABASE_SECRET_KEY`, and `ANTHROPIC_API_KEY` as for recipes. Redeploy.
5. On the bills page, **Show the address**, and set up forwarding as it explains. Postmark's **Send test** on the webhook goes nowhere, as its test has no household token: forward a real email instead.

### Cooking

**Cook** on a recipe (`/recipes/:id/cook`, `features/recipes/cook-mode.ts`) shows the ingredients, then one step at a time in large type. Move with Previous and Next, the arrow keys, or a swipe (`shared/page-swipe.ts`, as the planner's days). The screen stays on while it's open, and each step is read out as it shows.

### How sharing works (`src/app/sync/`, `supabase/schema.sql`)

- The app always works from this device's copy, so it works offline. Without signing in, nothing leaves the device.
- Each recipe, planned recipe, tick, extra, remembered aisle and day note is a record with `updatedAt` and, once deleted, `deletedAt` (deletions are kept so other devices learn of them). The newest change to a record wins.
- A sync fetches what the household changed since the last one, then sends what changed here. It runs a moment after each change, when the app comes back online or into view, and when Supabase Realtime says another device changed something.
- The server refuses a kind of record its schema doesn't list, so the device keeps it to send later. A version of the app that knows a new kind fetches everything once more, as an older version skipped those records.
- Supabase holds one `records` table, with row-level security so each person sees only their household, and only its adults see its bills. `supabase-js` loads only on a device that has signed in.

### Pictures (`shared/picture-field.ts`, `sync/picture-sync.ts`)

- **One each:** a recipe or a place in Days out can have a picture, from the phone's camera or library, added, changed or removed in its form. It shows on its card and its page. A place's fills its card in the list, with its name, area, rating and tags over the foot of it; its type and comments are on its page.
- **Shrunk first:** to at most 1200 px, as a JPEG (about 200 kB), on the device (`shared/shrink-photo.ts`). That also drops what the camera noted in the photo, such as where it was taken. An iPhone's HEIC photos open in Safari; a browser that can't read one says so.
- **Where they're kept:** the record has only the picture's id and size, so the page keeps room for it as it loads. The picture itself is in IndexedDB on the device (`core/picture-files.ts`), as localStorage is far too small, and in a private `pictures` bucket in Supabase Storage, in the household's own folder, which only its members can see. The app downloads them signed in, so there are no public links.
- **Offline or signed out,** a picture works on the device it was added on, and is sent once that device is online and in a household. Records always sync first, and don't wait for pictures; one still on its way shows as a box with an icon. A failed one is tried again after 5 seconds, then less often, and at the next sync.
- **Deleting:** a picture replaced or removed, or whose recipe or place is deleted, is kept for 30 days once nothing uses it, for Undo and for phones that have been offline. Then an adult's device deletes it from the server, which first checks that none of its records shows it, and each device deletes its own copy. The last person to leave a household deletes its pictures first, as the server can't.
- **Run `supabase/schema.sql` before deploying this version.** Without it, pictures stay on the device that added them and everything else still syncs. Until every device is updated, editing a recipe on an older version loses its picture (a place keeps its).
- Supabase's free plan has 1 GB of file storage. The bucket takes only JPEGs up to 1 MB, and 2,000 a household.

### Setting up Supabase

1. Create a free project (an EU region), open the SQL editor and run `supabase/schema.sql`. Run it again whenever it changes (it's safe to re-run): a kind of record it doesn't list, such as a new one, isn't saved or shared.
2. **Authentication → URL configuration:** set the Site URL to the Vercel address, and add it and `http://localhost:4200/sharing` as redirect URLs.
3. **Authentication → Emails → Magic Link:** include `{{ .Token }}` (the code) as well as `{{ .ConfirmationURL }}` (the link).
4. Supabase's own email only reaches the project's team, a few an hour. To sign in anyone else, set up custom SMTP (Resend's free plan works).
5. Put the Project URL and the publishable key in `src/app/sync/supabase-project.ts` (the app and the server functions both read them there), and the same address, as `https://` and `wss://`, in `connect-src` in `vercel.json`'s Content-Security-Policy, or the browser blocks it. A test (`api-tests/headers.test.ts`) checks they match. Both are public by design; never put the secret key in the app.
6. **Authentication → Sign In / Providers:** turn off **Allow new users to sign up**. The app is invite-only: it never creates accounts (`shouldCreateUser: false`), and this setting stops anyone creating one by calling Supabase directly.

### Inviting people

Only people you add can sign in. In Supabase, **Authentication → Users → Add user → Create new user**: enter their email, tick **Auto Confirm User**, and leave the password empty. They then sign in under Sharing in Settings with a code by email, and join your household with its join code. To remove someone, delete them there too. Anyone else who tries gets "That email hasn't been invited", and the server functions also refuse anyone who isn't in a household.

### Adding recipes faster

- **Paste a list** (on the recipe form): each line becomes a row. `core/ingredient-parser.ts` reads amounts (`1½`, `1 1/2`, `3-4` takes the larger), units (turning oz, lb and pints into g and ml), "2 x 400g tins" and "garlic cloves"; `core/aisle-guess.ts` guesses the aisle from the name. Headings like "For the sauce:" are skipped.
- **Start from a link** (new recipe, signed in): `api/import-recipe.ts` is a Vercel Function that fetches the page and returns its schema.org Recipe data, which most recipe sites publish. `core/recipe-schema.ts` reads the name, servings, ingredients and steps from it, and the form fills in for checking before saving. The recipe keeps a link to its page.
- The function answers only signed-in members of a household (it asks Supabase, with their token, which household they're in: sign-ups are off, but it checks anyway), fetches only public `http(s)` addresses on the usual ports (checked again after each redirect), and gives up after 8 seconds or 3 MB. Sites that block automated fetches, or pages without recipe data, get a message suggesting Paste a list. It only runs on Vercel: on `npm start`, importing says it works on the live site.
- **Paste the whole recipe, or use a photo** (new recipe, signed in): `api/tidy-recipe.ts` asks Claude (Opus 5.5, through the Anthropic API) to read messy text, or a photo of a cookbook page or handwritten card, into the recipe format: name, servings, ingredients with amounts, units and aisles, and the method. The form fills in for checking before saving. Photos are shrunk on the device to 1600 px first (`shared/shrink-photo.ts`). It's for pages without recipe data, recipes in messages, and books.
- The tidy-up function also answers only signed-in household members, and accepts up to 20,000 characters or one photo. `core/tidied-recipe.ts` reads Claude's answer, dropping anything that doesn't fit and guessing aisles Claude left as Other. It needs `ANTHROPIC_API_KEY` set in the Vercel project's environment variables (Production and Preview); without it the panel says it isn't set up. Each recipe costs a few pence of API use: set a monthly spend limit in the Claude Console as a backstop.
- `npm run test:api` type-checks the functions and runs their tests (`api-tests/`) in Node, against a fake internet.

### Look and feel

- **One look:** colours, corners and materials are variables in `src/styles/base.css`. Cards are white on a soft grey page, lifted by a faint shadow (`--shadow`) rather than outlined; in dark mode, where shadows hardly show, a faint edge (`--edge`) does the same. Corners come in four sizes: sheets (`--radius-sheet`), cards (`--radius`), the fields and rows inside them (`--radius-control`) and buttons, which are fully round (`--radius-button`). Buttons are filled, not outlined (`--fill`). Edges turn strong for anyone whose device asks for more contrast.
- **Headings:** page and card headings are in a serif (`--serif`): New York on Apple devices, Georgia elsewhere. Both come with the device, so there's nothing to download. Everything else is in the device's own sans (`--sans`).
- **Round ticks:** ticking something off, on the shopping list or in tasks, uses `.tick` in `src/styles/forms.css`. Options, such as **Show completed**, keep a square checkbox.
- **Header:** it takes the page's own colour. From 640 px wide it stays in view, translucent, with the page scrolling under it. Like the tab bar, it turns solid for less transparency or more contrast.
- **Icon buttons** (`shared/icon.ts`, and `.icon-button` in `src/styles/buttons.css`): adding is a green plus beside the page's heading, and other common actions, such as Edit, Remove and Add to shopping list, are outlined icons. Each has a name for screen readers that says what it acts on ("Edit Bananas"), and a tooltip. A page's one main step (**Cook**, **Add a visit**), anything that saves, cancels or deletes in a form, and the buttons on an empty page stay in words.

### Feeling like an app on a phone

- **Tab bar:** under 640 px wide, the main navigation becomes a translucent bar floating above the bottom of the page, in thumb reach. It turns solid if the phone asks for less transparency or more contrast.
- **Sections:** the tabs are in `sections.ts`. One can hold several pages, as **Meals** holds Planner and Recipes: they show as a segmented control at the top of each (`section-tabs.ts`), at every width, and Meals opens on the planner. Each page keeps its own address. A page further in, such as a recipe, leaves them off, as it has its own way back.
- **Changing page:** switching tab fades the new page in. Going further into a section (a recipe, then cooking it, or a place in Days out) slides the page over from the right, and coming back slides it off again; from 640 px wide that's a short slide and a fade. The header and tab bar stay put. The router uses the browser's own view transitions: `page-transition.ts` says which kind a change is, and `src/styles/page-transitions.css` moves the pages. With Reduce Motion on, pages just fade; a browser without view transitions changes page at once.
- **One bubble for the current tab** (`shared/tab-bubble.ts`): green tinted glass round the tab in the tab bar, and the raised pill between Planner and Recipes. Changing page stretches it towards the new tab, slides it across, and squashes it as it lands; tapped again on the way, it carries on from where it is. With Reduce Motion on it just fades.
- **Swipe a recipe or place closed** (`shared/swipe-back.ts`): on a phone, swiping a recipe, or a place in Days out, to the right closes it. The page follows the finger and goes back to the days out, or to the planner or the recipe list, whichever the recipe was opened from (`shared/page-history.ts`), so Back doesn't return to it. With Reduce Motion on, a clear swipe goes back with a plain fade. The very left edge is left to the phone's own swipe back.
- **Adding a recipe** opens a sheet over the list, like tasks, days out and bills. It has an address (`/recipes/new`), so Back closes it. What's typed isn't kept if it's closed without saving. Editing a recipe is still a page.
- **Search opens from a magnifying glass** (`shared/search-box.ts`) in the header of Recipes, Tasks and Days out. It stretches over the heading into a box with the cursor in it, and closes when you click or tap elsewhere. What you typed stays, with a dot on the glass to say the list is still narrowed; Escape clears it. With Reduce Motion on it fades in.
- **Tooltips** (`shared/tooltip.ts`, `appTooltip`, in place of `title`, which phones and keyboards never show): every button that's only an icon or a symbol, except the map's own zoom buttons, is named when a mouse rests on it, when it's reached with Tab, and, on a phone, when it's pressed and held. Held for its name, it isn't pressed when the finger lifts. Escape hides it. Screen readers use the button's own name instead.
- **Press feedback:** buttons, icons and tabs dim or shrink slightly the moment they're pressed. Hover styles apply only with a mouse, so they don't stick after a tap.
- **Sheets:** dialogs (choosing a recipe, pasting a list) rise from the bottom on a phone, and can be dragged down or flicked away by the handle or heading (`shared/sheet.ts`). The motion uses springs in Apple's terms, damping and response (`shared/spring.ts`): it starts from wherever the sheet is, carries on at the finger's speed, and judges a flick by where it's heading. With Reduce Motion on, sheets just fade.
- **The week as the heading** (`shared/week-nav.ts`): the Planner tab already names the page, so its heading is the week, with how far off it is ("Next week"). Changing week is read out and focus stays on the arrow. **This week** shows only on another week, and moves focus to the heading as it goes. **Copy last week's meals** is under **+ Add meal** while a week is empty and the one before isn't: on whichever day is showing on a phone, and on today, or Monday, on wider screens. Focus then goes to that day's first meal.
- **Changing week slides sideways** (`shared/side-slide.ts`): a later week comes in from the right as the old one leaves to the left, and an earlier one the other way. On a phone the whole week crosses the screen; on wider screens, and for the heading, it's a short slide and a fade. Pressed again on the way, it carries on from where it is. With Reduce Motion on, the new week fades in.
- **One day at a time:** on a phone the planner shows a single day, opening on today (or Monday for another week), with a row of day tabs; a dot marks days with meals. Swipe sideways to move a day: the day follows the finger, resists past Monday and Sunday, and a flick is judged by where it's heading (`shared/page-swipe.ts`). Up and down still scroll. With Reduce Motion on, days change without sliding.
- **Calm meal cards:** a day's meals are rows with a line between, each showing just its name, two lines at most, and how many it serves. Tapping it opens a sheet to view the recipe, change the servings, change the recipe or remove it.
- **Dark mode:** the app follows the device's light or dark setting, colours and all, including the status bar. Every page is checked with axe in both.
- **Undo, not "Are you sure?":** **Delete recipe** sits at the foot of the recipe, away from Edit, and deletes at once. A bar offers **Undo** (`shared/undo.ts`, `shared/undo-bar.ts`), which puts the recipe back on the days it was planned. Focus moves to Undo; the bar goes at the next page change or with ×.
- **Full screen from the Home Screen:** the status bar takes the page's colour, and the page runs under the home bar, keeping clear of it.

## Project layout

```
api/
  import-recipe.ts      Vercel Function: fetches a recipe page's data
  tidy-recipe.ts        Vercel Function: Claude reads pasted text or a photo
  inbound-email.ts      Vercel Function: Postmark's webhook, storing a provider's email and Claude's reading
  find-place.ts         Vercel Function: looks a place, town or postcode up on OpenStreetMap
  email-address.ts      Vercel Function: the household's address for providers' emails, for an adult
  _lib/server.ts        what the functions share (sign-in check, Supabase calls, JSON replies, ApiError)
  _lib/claude.ts        the Claude model and client
src/app/
  app.ts                the header, main navigation and page
  sections.ts           the main navigation's sections and their pages; section-tabs.ts (a section's tabs)
  page-transition.ts    whether a change of page fades, pushes further in or comes back
  core/                 data + logic, no UI
    models.ts           Recipe, PlannedMeal, ShoppingItem, units, aisles
    storage.service.ts  the ONLY place that touches localStorage
    picture-files.ts    the ONLY place that touches IndexedDB: this device's pictures; picture-store.ts shows them
    synced-collection.ts  records with change times, deletions and what's unsent
    local-records.ts    the device's copy of every collection
    recipe-store.ts     recipes (signals)
    meal-plan-store.ts  the plan (recipes per day) + which week is showing
    day-notes.ts        a note per day
    todo-store.ts       tasks; todo-categories.ts, family.ts; todo-groups.ts (sections and filters)
    days-out-store.ts   places and visits; days-out-models.ts, days-out.ts (listing, distance), found-place.ts (search results)
    web-address.ts      checking and tidying a typed web address
    bill-store.ts       bills, their payments and payday; bill-models.ts
    bill-schedule.ts    due dates, prices on a day, renewals and quotes, payday; bill-summary.ts (totals, attention)
    bill-email.ts       providers' emails: Claude's reading, senders, text and links, suggested changes; bill-email-store.ts
    money.ts            pence as pounds, and back
    rank.ts             order by a number per record, for drag and drop
    shopping-list.service.ts  the one list: rows, ticking, adding, removing
    shopping-needs.ts   what the recipes on the list need, across weeks
    shopping-ticks.ts   what's been ticked or removed, and how much that covers
    aisle-memory.ts     the aisle the household put each ingredient in
    item-suggestions.ts what's been on the list before, suggested while typing; read-item.ts ("2 tins tomatoes")
    ingredient-utils.ts merging / unit conversion (well tested)
    buy-amount.ts       rounding up what's sold whole
  features/
    planner/            week grid, day tabs, meal sheet, recipe picker, note sheet, ingredients sheet
    recipes/            list, detail, form (Signal Forms), cook mode, ingredient list
    shopping/           shopping list, added recipes, add item sheet (with suggestions), aisle picker, item editor
    todos/              tasks page, filters, task row, task sheet
    bills/              bills page, bill row and sheet, renewal, attention, overview, payday, emails
    days-out/           days out page, place page, place and visit sheets, place search, near a town, map, putting a pin on it
    settings/           settings: family, task categories, sharing
    sharing/            sign in, start or join a household, who's an adult (a section of Settings)
  sync/                 the Supabase backend and project (supabase-project.ts), sync rounds, pictures, account state
  testing/              fake backend, server and wake lock for tests; test bills, emails and the bills page
  shared/               server functions, week navigation, quantity pipe, icons, sheets, springs, page swipe, swipe back, page history, tab bubble, side slide, list motion, drag to reorder, name lists, task categories, wake lock, undo, tooltips, search box, deleting from a page, pictures (choosing, showing, shrinking)
src/styles/             global styles in parts (base, header, layout, buttons, forms, recipes, dialogs…)
tools/css-size.mjs      the 300-line limit for stylesheets
vercel.json             hosting: security headers, including the Content-Security-Policy
```

## Roadmap

Everything above is built, bills included. Later, maybe: more than one picture each, photos of a visit, a picture from a recipe's web page, a planned trip on the planner, and a task to book it.
