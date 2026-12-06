import { SyncedCollection } from '../core/synced-collection';
import { FakeSyncServer, fakeDevice } from '../testing/fake-sync-server';
import { PULL_PAGE_SIZE, syncOnce } from './sync-once';

describe('syncOnce', () => {
  let server: FakeSyncServer;
  const clockA = { now: 1000 };
  const clockB = { now: 1000 };
  let a: SyncedCollection<unknown>[];
  let b: SyncedCollection<unknown>[];
  let seqA: number;
  let seqB: number;

  const recipes = (device: SyncedCollection<unknown>[]) => device[0];
  const ticks = (device: SyncedCollection<unknown>[]) => device[2];
  const syncA = async () => (seqA = (await syncOnce(server, a, seqA)).seq);
  const syncB = async () => (seqB = (await syncOnce(server, b, seqB)).seq);

  beforeEach(() => {
    server = new FakeSyncServer();
    clockA.now = 1000;
    clockB.now = 1000;
    a = fakeDevice(clockA);
    b = fakeDevice(clockB);
    seqA = 0;
    seqB = 0;
  });

  it("gets one device's changes to the other", async () => {
    recipes(a).put('r1', { name: 'Chilli' });
    await syncA();
    await syncB();
    expect(recipes(b).get('r1')).toEqual({ name: 'Chilli' });
    expect(recipes(a).pendingRecords()).toEqual([]);
  });

  it('merges both devices, keeping what each made before they joined', async () => {
    recipes(a).put('r1', { name: 'Chilli' });
    recipes(b).put('r2', { name: 'Pasta' });
    await syncA();
    await syncB();
    await syncA();
    expect(recipes(a).items()).toHaveLength(2);
    expect(recipes(b).items()).toHaveLength(2);
  });

  it('keeps the most recent change when both edit the same thing', async () => {
    recipes(a).put('r1', { name: 'Chilli' });
    await syncA();
    await syncB();

    clockA.now = 2000;
    recipes(a).put('r1', { name: 'Chilli con carne' });
    clockB.now = 3000;
    recipes(b).put('r1', { name: 'Veggie chilli' });
    await syncA();
    await syncB();
    await syncA();

    expect(recipes(a).get('r1')).toEqual({ name: 'Veggie chilli' });
    expect(recipes(b).get('r1')).toEqual({ name: 'Veggie chilli' });
  });

  it('passes deletions on', async () => {
    recipes(a).put('r1', { name: 'Chilli' });
    await syncA();
    await syncB();
    clockB.now = 2000;
    recipes(b).remove('r1');
    await syncB();
    await syncA();
    expect(recipes(a).get('r1')).toBeUndefined();
  });

  it('lets two people tick different items at the same time', async () => {
    clockA.now = 2000;
    clockB.now = 2000;
    ticks(a).put('w|milk', { week: 'w', itemId: 'milk' });
    ticks(b).put('w|eggs', { week: 'w', itemId: 'eggs' });
    await syncA();
    await syncB();
    await syncA();
    expect(ticks(a).items()).toHaveLength(2);
    expect(ticks(b).items()).toHaveLength(2);
  });

  it("doesn't overwrite a change made here while it was fetching", async () => {
    recipes(a).put('r1', { name: 'Old' });
    await syncA();
    await syncB();
    clockB.now = 5000;
    recipes(b).put('r1', { name: 'Newer here' });
    clockA.now = 2000;
    recipes(a).put('r1', { name: 'Older elsewhere' });
    await syncA();
    await syncB();
    expect(recipes(b).get('r1')).toEqual({ name: 'Newer here' });
  });

  it('fetches in pages', async () => {
    recipes(a).apply(
      Array.from({ length: PULL_PAGE_SIZE + 20 }, (_, i) => ({ id: `r${i}`, data: { i } })),
    );
    await syncA();
    const result = await syncOnce(server, b, 0);
    expect(result.fetched).toBe(PULL_PAGE_SIZE + 20);
    expect(recipes(b).items()).toHaveLength(PULL_PAGE_SIZE + 20);
  });

  it('only fetches what changed since last time', async () => {
    recipes(a).put('r1', { name: 'Chilli' });
    await syncA();
    await syncB();
    const again = await syncOnce(server, b, seqB);
    expect(again.fetched).toBe(0);
    expect(again.sent).toBe(0);
  });

  it('keeps a kind of record the server refuses, to send once the server takes it', async () => {
    const aisles = (device: SyncedCollection<unknown>[]) => device[4];
    expect(aisles(a).kind).toBe('aisle');
    server.kinds = ['recipe', 'meal', 'tick', 'extra'];
    recipes(a).put('r1', { name: 'Chilli' });
    aisles(a).put('oat milk', { name: 'oat milk', aisle: 'dairy-eggs' });

    await expect(syncA()).rejects.toThrow('Unknown kind of record');
    expect(recipes(a).pendingRecords()).toEqual([]);
    expect(aisles(a).pendingRecords()).toHaveLength(1);

    server.kinds = ['recipe', 'meal', 'tick', 'extra', 'aisle'];
    await syncA();
    await syncB();
    expect(aisles(b).get('oat milk')).toEqual({ name: 'oat milk', aisle: 'dairy-eggs' });
  });
});
