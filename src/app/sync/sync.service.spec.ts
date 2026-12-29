import { TestBed } from '@angular/core/testing';
import { BillStore } from '../core/bill-store';
import { PictureStore } from '../core/picture-store';
import { RecipeStore } from '../core/recipe-store';
import { testBill } from '../testing/bills';
import { FakeBackend, provideFakeBackend } from '../testing/fake-backend';
import { AccountService } from './account.service';
import { SyncService } from './sync.service';

describe('SyncService with a household', () => {
  let backend: FakeBackend;
  let account: AccountService;
  let sync: SyncService;
  let recipes: RecipeStore;

  beforeEach(async () => {
    backend = new FakeBackend();
    TestBed.configureTestingModule({ providers: provideFakeBackend(backend) });
    account = TestBed.inject(AccountService);
    sync = TestBed.inject(SyncService);
    recipes = TestBed.inject(RecipeStore);
    await account.verifyCode('me@example.com', backend.code);
    await vi.waitFor(() => expect(account.household()).toBeNull());
  });

  afterEach(() => vi.useRealTimers());

  const serverRecipes = async () =>
    (await backend.pull(0, 500)).records.filter((r) => r.kind === 'recipe' && !r.deleted_at);

  it('merges what was on this device into the household on joining', async () => {
    recipes.add({ name: 'Soup', servings: 2, steps: [], ingredients: [] });
    await account.joinHousehold('k7pm-3qxr');
    TestBed.tick();
    await vi.waitFor(async () => expect(await serverRecipes()).toHaveLength(1));
    expect(sync.status()).toBe('synced');
  });

  it('takes in a change from another device as soon as the server says so', async () => {
    await account.createHousehold('Our kitchen');
    TestBed.tick();
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));

    await backend.push([
      {
        kind: 'recipe',
        id: 'from-partner',
        updated_at: Date.now(),
        deleted_at: null,
        data: { id: 'from-partner', name: 'Curry', servings: 4, steps: [], ingredients: [] },
      },
    ]);
    backend.notifyChange();
    await vi.waitFor(() => expect(recipes.byId('from-partner')?.name).toBe('Curry'), {
      timeout: 2000,
    });
  });

  it('sends a change made here soon after it', async () => {
    await account.createHousehold('Our kitchen');
    TestBed.tick();
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));
    // The send waits CHANGE_DELAY_MS (1.5 s) after the change. Waiting for it in real time
    // failed once on CI: vi.waitFor reports its last check when time runs out without checking
    // again, so a page stalled past both the delay and the wait fails even if the send then
    // went. Fake timers move the clock instead, and also show the send waits for the delay.
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    recipes.add({ name: 'Pancakes', servings: 2, steps: [], ingredients: [] });
    TestBed.tick();
    await vi.advanceTimersByTimeAsync(1499);
    expect(await serverRecipes()).toHaveLength(0);

    await vi.advanceTimersByTimeAsync(1);
    expect(await serverRecipes()).toHaveLength(1);
  });

  it("removes the household's data from this device on signing out", async () => {
    await account.createHousehold('Our kitchen');
    recipes.add({ name: 'Soup', servings: 2, steps: [], ingredients: [] });
    TestBed.tick();
    await sync.syncNow();
    await account.signOut();
    TestBed.tick();
    expect(recipes.recipes()).toEqual([]);
    expect(account.state()).toBe('signed-out');
    expect(sync.status()).toBe('off');
  });

  it('stays signed out when a sync was still running', async () => {
    await account.createHousehold('Our kitchen');
    TestBed.tick();
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));
    let answer = () => undefined as void;
    vi.spyOn(backend, 'pull').mockImplementationOnce(
      () =>
        // No longer an adult, as far as the server knows, now they're signed out
        new Promise((resolve) => {
          answer = () => resolve({ now: backend.now, adult: false, records: [] });
        }),
    );
    const running = sync.syncNow();
    // It finishes just as the pictures are being cleared, before the page has caught up
    vi.spyOn(TestBed.inject(PictureStore), 'clear').mockImplementationOnce(async () => {
      answer();
      await running;
    });
    await account.signOut();
    TestBed.tick();
    expect(account.household()).toBeUndefined();
    expect(sync.status()).toBe('off');
  });

  it("keeps the household's bills from someone who isn't an adult", async () => {
    // An adult's bill, already on the server
    const { id: _id, createdAt: _c, updatedAt: _u, ...draft } = testBill();
    await backend.push([
      {
        kind: 'bill',
        id: 'adults',
        updated_at: Date.now(),
        deleted_at: null,
        data: testBill({ id: 'adults' }),
      },
    ]);
    const bills = TestBed.inject(BillStore);
    bills.add({ ...draft, name: 'My own' });

    // Joining makes them a child: this device's bills go, and the household's don't come
    await account.joinHousehold('k7pm-3qxr');
    TestBed.tick();
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));
    expect(bills.bills()).toEqual([]);

    // Made an adult, they're all fetched again, and now include the bills
    backend.household = {
      ...backend.household!,
      adults: ['partner@example.com', 'me@example.com'],
    };
    await account.refreshHousehold();
    await sync.syncNow();
    expect(bills.bills().map((b) => b.id)).toEqual(['adults']);
  });

  it('notices at the next sync when another adult makes this device a child', async () => {
    await account.createHousehold('Home');
    TestBed.tick();
    const { id: _id, createdAt: _c, updatedAt: _u, ...draft } = testBill();
    const bills = TestBed.inject(BillStore);
    bills.add(draft);
    TestBed.tick();
    await sync.syncNow();
    expect(account.adult()).toBe(true);

    // Changed on someone else's phone
    backend.household = { ...backend.household!, adults: ['partner@example.com'] };
    await sync.syncNow();
    TestBed.tick();
    expect(account.adult()).toBe(false);
    expect(bills.bills()).toEqual([]);
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));
  });
});
