import { TestBed } from '@angular/core/testing';
import { RecipeStore } from '../core/recipe-store';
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
    recipes.add({ name: 'Pancakes', servings: 2, steps: [], ingredients: [] });
    TestBed.tick();
    await vi.waitFor(async () => expect(await serverRecipes()).toHaveLength(1), {
      timeout: 4000,
    });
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
});
