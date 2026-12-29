import { TestBed } from '@angular/core/testing';
import { testPhoto } from '../testing/pictures';
import { PictureFiles } from './picture-files';
import { PictureStore } from './picture-store';

describe('PictureStore', () => {
  let store: PictureStore;

  beforeEach(() => (store = TestBed.inject(PictureStore)));
  afterEach(() => TestBed.inject(PictureStore).clear());

  const size = async (url: string) => (await (await fetch(url)).blob()).size;

  /** As the app does when it's opened again: nothing in memory. */
  function reopen(): void {
    TestBed.resetTestingModule();
    store = TestBed.inject(PictureStore);
  }

  it('shows a picture at once when added, and again after the app is reopened', async () => {
    const photo = await testPhoto();
    const id = (await store.add(photo))!;
    expect(await size(store.url(id)()!)).toBe(photo.size);

    reopen();
    const url = store.url(id);
    expect(url()).toBeUndefined();
    await vi.waitFor(() => expect(url()).toMatch(/^blob:/));
    expect(await size(url()!)).toBe(photo.size);
  });

  it("says when one isn't on this device, then shows it once it arrives", async () => {
    const id = crypto.randomUUID();
    const url = store.url(id);
    await vi.waitFor(() => expect(url()).toBeNull());
    await store.received(id, await testPhoto(), 'home');
    expect(url()).toMatch(/^blob:/);
    expect((await TestBed.inject(PictureFiles).all()).get(id)).toBe('home');
  });

  it("gives no id when this device can't keep it", async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(TestBed.inject(PictureFiles), 'put').mockRejectedValue(new Error('full'));
    expect(await store.add(await testPhoto())).toBeNull();
  });

  it('works again after the browser drops its connection to the pictures', async () => {
    const id = (await store.add(await testPhoto()))!;
    const transaction = vi.spyOn(IDBDatabase.prototype, 'transaction');
    transaction.mockImplementationOnce(() => {
      throw new DOMException('Connection lost', 'InvalidStateError');
    });
    expect(await TestBed.inject(PictureFiles).get(id)).not.toBeNull();
  });

  it('leaves nothing behind once cleared', async () => {
    const id = (await store.add(await testPhoto()))!;
    const url = store.url(id);
    await store.clear();
    expect(url()).toBeNull();
    reopen();
    expect((await TestBed.inject(PictureFiles).all()).size).toBe(0);
  });
});
