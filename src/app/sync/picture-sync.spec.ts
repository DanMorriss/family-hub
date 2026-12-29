import { TestBed } from '@angular/core/testing';
import { DaysOutStore } from '../core/days-out-store';
import { LocalRecords } from '../core/local-records';
import { Picture } from '../core/models';
import { PictureFiles } from '../core/picture-files';
import { PictureStore } from '../core/picture-store';
import { RecipeStore } from '../core/recipe-store';
import { testPlace } from '../testing/days-out';
import { FakeBackend, provideFakeBackend } from '../testing/fake-backend';
import { addTestPicture, testPhoto } from '../testing/pictures';
import { AccountService } from './account.service';
import { PictureSync } from './picture-sync';
import { SyncService } from './sync.service';

describe('PictureSync', () => {
  const DAY_MS = 24 * 60 * 60_000;
  let backend: FakeBackend;
  let account: AccountService;
  let sync: SyncService;
  let pictures: PictureSync;
  let recipes: RecipeStore;

  beforeEach(async () => {
    backend = new FakeBackend();
    backend.now = Date.now();
    TestBed.configureTestingModule({ providers: provideFakeBackend(backend) });
    account = TestBed.inject(AccountService);
    sync = TestBed.inject(SyncService);
    pictures = TestBed.inject(PictureSync);
    recipes = TestBed.inject(RecipeStore);
    await account.verifyCode('me@example.com', backend.code);
    await vi.waitFor(() => expect(account.household()).toBeNull());
  });

  afterEach(async () => {
    vi.useRealTimers();
    account.household.set(null);
    await TestBed.inject(PictureStore).clear();
  });

  const soup = (picture?: Picture) =>
    recipes.add({ name: 'Soup', servings: 2, steps: [], ingredients: [], picture });

  async function join(): Promise<void> {
    await account.createHousehold('Home');
    TestBed.tick();
    await vi.waitFor(() => expect(sync.status()).toBe('synced'));
    await pictures.sync();
  }

  async function syncAll(): Promise<void> {
    await sync.syncNow();
    await pictures.sync();
  }

  /** The app being opened every few days. */
  async function daysPass(days: number): Promise<void> {
    for (let left = days; left > 0; left -= 6) {
      // And a little, for the time the last sync itself took
      backend.now += Math.min(left, 6) * DAY_MS + 60_000;
      await syncAll();
    }
  }

  const onDevice = async (id: string) => (await TestBed.inject(PictureFiles).all()).has(id);

  /** A recipe with a picture, added on someone else's phone. */
  async function partnerAdds(id: string): Promise<void> {
    await backend.push([
      {
        kind: 'recipe',
        id: 'theirs',
        updated_at: backend.now,
        deleted_at: null,
        data: {
          id: 'theirs',
          name: 'Curry',
          servings: 4,
          steps: [],
          ingredients: [],
          picture: { id, width: 40, height: 30 },
        },
      },
    ]);
  }

  it('sends pictures added before joining a household, and only once', async () => {
    const [one, two] = [await addTestPicture(), await addTestPicture()];
    soup(one);
    TestBed.inject(DaysOutStore).add(testPlace({ picture: two }));
    // Chosen, but its recipe was never saved
    await addTestPicture();
    await join();
    expect([...backend.pictures.keys()].sort()).toEqual([one.id, two.id].sort());

    const upload = vi.spyOn(backend, 'uploadPicture');
    await syncAll();
    expect(upload).not.toHaveBeenCalled();
  });

  it('fetches pictures added elsewhere, and keeps them', async () => {
    await join();
    const id = crypto.randomUUID();
    backend.pictures.set(id, await testPhoto());
    await partnerAdds(id);
    await syncAll();
    expect(TestBed.inject(PictureStore).url(id)()).toMatch(/^blob:/);
    expect(await onDevice(id)).toBe(true);
  });

  it('never asks the server for something that is not a picture', async () => {
    await join();
    const download = vi.spyOn(backend, 'downloadPicture');
    await partnerAdds('../someone-else/photo');
    await syncAll();
    expect(recipes.byId('theirs')).toBeDefined();
    expect(download).not.toHaveBeenCalled();
  });

  it('syncs the records without the pictures, then tries those again by itself', async () => {
    backend.failPictures = true;
    const picture = await addTestPicture();
    soup(picture);
    await join();
    expect((await backend.pull(0, 500)).records.map((r) => r.kind)).toEqual(['recipe']);
    expect(sync.status()).toBe('synced');
    expect(await pictures.send()).toBe(false);

    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    await pictures.sync();
    backend.failPictures = false;
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    await vi.waitFor(() => expect(backend.pictures.has(picture.id)).toBe(true));
    expect(await pictures.send()).toBe(true);
  });

  it('deletes a picture here and on the server a month after nothing uses it', async () => {
    const [old, current] = [await addTestPicture(), await addTestPicture()];
    const recipe = soup(old);
    await join();
    // Replaced
    recipes.update({ ...recipe, picture: current });
    await daysPass(29);
    expect(backend.pictures.has(old.id)).toBe(true);

    await daysPass(12);
    expect([...backend.pictures.keys()]).toEqual([current.id]);
    expect(await onDevice(old.id)).toBe(false);
    expect(await onDevice(current.id)).toBe(true);
  });

  it('keeps the picture of a recipe that is deleted and then put back', async () => {
    const picture = await addTestPicture();
    const recipe = soup(picture);
    await join();
    recipes.remove(recipe.id);
    await daysPass(1);
    recipes.update(recipe);
    await daysPass(40);
    // Gone again: the month starts afresh
    recipes.remove(recipe.id);
    await daysPass(1);
    expect(backend.pictures.has(picture.id)).toBe(true);
    expect(await onDevice(picture.id)).toBe(true);
  });

  it("leaves the server's pictures alone on a child's device", async () => {
    await join();
    backend.pictures.set(crypto.randomUUID(), await testPhoto());
    backend.household = { ...backend.household!, adults: ['partner@example.com'] };
    await account.refreshHousehold();
    await daysPass(60);
    expect(backend.pictures.size).toBe(1);
  });

  it("never deletes one the server's records still show, if this device has lost some", async () => {
    const picture = await addTestPicture();
    soup(picture);
    await join();
    // Its recipes didn't fit on this device, say
    TestBed.inject(LocalRecords).collection('recipe').clear();
    await daysPass(60);
    expect(backend.pictures.has(picture.id)).toBe(true);
  });

  it('sends a picture again if the server has lost it', async () => {
    const picture = await addTestPicture();
    soup(picture);
    await join();
    backend.pictures.clear();
    await daysPass(1);
    await vi.waitFor(() => expect(backend.pictures.has(picture.id)).toBe(true));
  });

  it('counts a picture added while another is being sent', async () => {
    await join();
    soup(await addTestPicture());
    let finish = () => undefined as void;
    const upload = vi
      .spyOn(backend, 'uploadPicture')
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const first = pictures.send();
    await vi.waitFor(() => expect(upload).toHaveBeenCalledOnce());
    const late = await addTestPicture();
    soup(late);
    const second = pictures.send();
    finish();
    expect(await first).toBe(true);
    expect(await second).toBe(true);
    expect(backend.pictures.has(late.id)).toBe(true);
  });

  it("knows what hasn't been sent when the household can't be looked up", async () => {
    soup(await addTestPicture());
    await join();
    account.household.set(undefined);
    expect(await pictures.send()).toBe(true);
    soup(await addTestPicture());
    expect(await pictures.send()).toBe(false);
  });

  it('sends the pictures again if leaving fails after they were deleted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const picture = await addTestPicture();
    soup(picture);
    await join();
    vi.spyOn(backend, 'removePictures').mockImplementationOnce(async () => {
      backend.pictures.clear();
      throw new Error('offline');
    });
    vi.spyOn(backend, 'leaveHousehold').mockRejectedValueOnce(new Error('offline'));
    await expect(account.leaveHousehold()).rejects.toThrow('offline');
    expect(await pictures.send()).toBe(true);
    expect(backend.pictures.has(picture.id)).toBe(true);
  });

  it("takes the household's pictures off this device on signing out", async () => {
    const picture = await addTestPicture();
    soup(picture);
    await join();
    await account.signOut();
    expect(await onDevice(picture.id)).toBe(false);
    expect(backend.pictures.has(picture.id)).toBe(true);
  });

  it("deletes the household's pictures only when the last person leaves", async () => {
    const picture = await addTestPicture();
    soup(picture);
    await join();
    const { members } = backend.household!;
    backend.household = { ...backend.household!, members: [...members, 'partner@example.com'] };
    await account.leaveHousehold();
    expect(backend.pictures.size).toBe(1);

    await join();
    await account.leaveHousehold();
    expect(backend.pictures.size).toBe(0);
  });

  it('still lets someone leave when the pictures cannot be deleted', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    await join();
    backend.failPictures = true;
    await account.leaveHousehold();
    expect(account.household()).toBeNull();
  });
});
