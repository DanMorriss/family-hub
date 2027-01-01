import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { addDays, toIsoDate } from '../../core/date-utils';
import { DaysOutStore } from '../../core/days-out-store';
import { PictureStore } from '../../core/picture-store';
import { ServerCallFailed, ServerFunctions } from '../../shared/server-functions';
import { AccountService } from '../../sync/account.service';
import { nominatimPlace, testPlace, testVisit } from '../../testing/days-out';
import { FakeBackend, provideFakeBackend } from '../../testing/fake-backend';
import { addTestPicture, choosePicture, testPhoto } from '../../testing/pictures';

describe('Days out pages', () => {
  let fixture: ComponentFixture<App>;
  let store: DaysOutStore;
  let backend: FakeBackend;

  beforeEach(() => {
    backend = new FakeBackend();
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding()), provideFakeBackend(backend)],
    });
    fixture = TestBed.createComponent(App);
    store = TestBed.inject(DaysOutStore);
  });

  const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
    (fixture.nativeElement as HTMLElement).querySelector<T>(selector)!;
  const button = (within: string, text: string) =>
    [...el(within).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text))!;
  const cards = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll('.card-title')].map((c) =>
      c.textContent.trim(),
    );
  const active = () => document.activeElement;

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }

  function type(selector: string, value: string): void {
    const field = el<HTMLInputElement>(selector);
    field.value = value;
    field.dispatchEvent(new Event('input'));
  }

  const signIn = () => TestBed.inject(AccountService).verifyCode('me@example.com', backend.code);
  /** Stands in for api/find-place.ts. */
  const finds = (...places: unknown[]) =>
    vi.spyOn(TestBed.inject(ServerFunctions), 'post').mockResolvedValue({ places });

  it('adds a place found by name, then a visit to it', async () => {
    await signIn();
    const post = finds(nominatimPlace());
    await visit('/days-out');
    button('main', 'Add your first place').click();
    await fixture.whenStable();

    type('#place-find', 'yorkshire wildlife park');
    el('#place-find').dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
    );
    // The only one found is picked
    await vi.waitFor(() => expect(active()?.id).toBe('place-location-remove'));
    expect(post).toHaveBeenCalledExactlyOnceWith('/api/find-place', {
      query: 'yorkshire wildlife park',
    });
    expect(el<HTMLInputElement>('#place-name').value).toBe('Yorkshire Wildlife Park');
    expect(el<HTMLInputElement>('#place-area').value).toBe('Doncaster, South Yorkshire');

    type('#place-url', 'yorkshirewildlifepark.com');
    type('#place-name', '  ');
    button('.place-sheet', 'Add place').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-name'));
    type('#place-name', 'Yorkshire Wildlife Park');
    button('.place-sheet', 'Add place').click();
    await vi.waitFor(() => expect(active()?.textContent).toBe('Yorkshire Wildlife Park'));
    expect(active()?.tagName).toBe('H1');
    const { place } = store.summaries()[0];
    expect(place.url).toBe('https://yorkshirewildlifepark.com');
    expect(el('.links').textContent).toContain('Open in Maps');

    const add = button('.page-header', 'Add a visit');
    // As a real click would, so focus comes back to it
    add.focus();
    add.click();
    await fixture.whenStable();
    button('.visit-sheet', 'Add visit').click();
    await vi.waitFor(() =>
      expect(el('#visit-rating-error')?.textContent).toContain('Choose how many stars.'),
    );
    expect(active()?.getAttribute('type')).toBe('radio');

    el<HTMLInputElement>('.visit-sheet input[value="5"]').click();
    type('#visit-comments', 'Polar bears!');
    type('#visit-cost', '0');
    button('.visit-sheet', 'Add visit').click();
    await vi.waitFor(() => expect(store.summaries()[0].rating).toBe(5));
    await fixture.whenStable();
    expect(el('.visits').textContent).toContain('Polar bears!');
    expect(el('.visits').textContent).toContain('Free');
    expect(active()).toBe(add);
  });

  it('adds a picture to a place, changes other things about it, then removes it', async () => {
    await visit('/days-out');
    button('main', 'Add your first place').click();
    await fixture.whenStable();
    type('#place-name', 'Whitby');
    choosePicture(el('.place-sheet'), await testPhoto());
    button('.place-sheet', 'Add place').click();
    const picture = () => store.summaries()[0]?.place.picture;
    await vi.waitFor(() => expect(picture()).toMatchObject({ width: 40, height: 30 }));
    await vi.waitFor(() =>
      expect(el<HTMLImageElement>('.page-picture img')?.alt).toBe('Picture of Whitby'),
    );

    const added = picture();
    el('#edit-place').click();
    await fixture.whenStable();
    type('#place-area', 'North Yorkshire');
    button('.place-sheet', 'Save').click();
    await vi.waitFor(() => expect(store.summaries()[0].place.area).toBe('North Yorkshire'));
    expect(picture()).toEqual(added);
    await visit('/days-out');
    expect(el('.pictured .backdrop img')).not.toBeNull();

    await visit(`/days-out/${store.summaries()[0].place.id}`);
    el('#edit-place').click();
    await fixture.whenStable();
    button('.place-sheet', 'Remove picture').click();
    await vi.waitFor(() => expect(active()?.id).toBe('picture-file'));
    button('.place-sheet', 'Save').click();
    await vi.waitFor(() => expect(picture()).toBeNull());
    await vi.waitFor(() => expect(el('.page-picture')).toBeNull());
    await TestBed.inject(PictureStore).clear();
  });

  it('shows only the main points over a picture, and everything without one', async () => {
    const picture = await addTestPicture();
    const known = { type: 'beach', setting: 'outdoor' } as const;
    for (const draft of [
      testPlace({ ...known, name: 'Whitby', area: 'North Yorkshire', picture }),
      testPlace({ ...known, name: 'Filey' }),
    ]) {
      store.addVisit(store.add(draft).id, testVisit({ comments: 'Fish and chips', cost: 0 }));
    }
    await visit('/days-out');
    const card = (name: string) =>
      [...(fixture.nativeElement as HTMLElement).querySelectorAll('.card')].find((c) =>
        c.textContent.includes(name),
      )!;
    expect(card('Whitby').textContent).toContain('North Yorkshire');
    expect(card('Whitby').textContent).toContain('4 out of 5 stars');
    expect(card('Whitby').textContent).toContain('Free');
    expect(card('Whitby').textContent).not.toContain('Beach');
    expect(card('Whitby').textContent).not.toContain('Fish and chips');
    expect(card('Filey').textContent).toContain('Beach');
    expect(card('Filey').textContent).toContain('Fish and chips');
    // A tap anywhere on the picture opens the place
    card('Whitby').scrollIntoView({ block: 'center' });
    const { left, top, width } = card('Whitby').getBoundingClientRect();
    expect(document.elementFromPoint(left + width / 2, top + 20)).toBe(
      card('Whitby').querySelector('.card-title a'),
    );
    await TestBed.inject(PictureStore).clear();
  });

  it("refuses a visit on a day that hasn't happened", async () => {
    const { id } = store.add(testPlace());
    await visit(`/days-out/${id}`);
    button('.page-header', 'Add a visit').click();
    await fixture.whenStable();
    el<HTMLInputElement>('.visit-sheet input[value="3"]').click();
    type('#visit-date', addDays(toIsoDate(new Date()), 1));
    button('.visit-sheet', 'Add visit').click();
    await vi.waitFor(() => expect(active()?.id).toBe('visit-date'));
    expect(el('#visit-date-error').textContent).toContain("hasn't happened");
    expect(store.summaries()[0].visits).toEqual([]);
  });

  it('changes a visit, and focus goes back to it', async () => {
    const { id } = store.add(testPlace());
    const old = store.addVisit(id, testVisit({ date: '2025-01-01', rating: 2, cost: 1250 }));
    store.addVisit(id, testVisit({ date: '2025-06-01' }));
    await visit(`/days-out/${id}`);
    el(`#edit-visit-${old.id}`).click();
    await fixture.whenStable();
    expect(el<HTMLInputElement>('.visit-sheet input[value="2"]').checked).toBe(true);
    expect(el<HTMLInputElement>('#visit-cost').value).toBe('12.50');
    // Now the newest, so it moves to the top
    type('#visit-date', '2025-12-01');
    button('.visit-sheet', 'Save').click();
    await vi.waitFor(() => expect(store.summaries()[0].visits[0].id).toBe(old.id));
    await vi.waitFor(() => expect(active()?.id).toBe(`edit-visit-${old.id}`));
  });

  it('deletes a visit, with Undo', async () => {
    const { id } = store.add(testPlace());
    const { id: visitId } = store.addVisit(id, testVisit());
    await visit(`/days-out/${id}`);
    el(`#edit-visit-${visitId}`).click();
    await fixture.whenStable();
    button('.visit-sheet', 'Delete').click();
    await vi.waitFor(() => expect(active()?.classList).toContain('undo-button'));
    expect(store.summaries()[0].visits).toEqual([]);
    el('.undo-button').click();
    expect(store.summaries()[0].visits.length).toBe(1);
  });

  it('deletes a place, going back to the list, with Undo', async () => {
    const { id } = store.add(testPlace());
    store.addVisit(id, testVisit());
    await visit(`/days-out/${id}`);
    button('.place-footer', 'Delete place').click();
    await vi.waitFor(() => expect(active()?.classList).toContain('undo-button'));
    expect(TestBed.inject(Router).url).toBe('/days-out');
    expect(store.summaries()).toEqual([]);
    el('.undo-button').click();
    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe(`/days-out/${id}`));
    expect(store.summaries()[0].visits.length).toBe(1);
  });

  it('looks near a town, choosing from what was found, and keeps that on coming back', async () => {
    const york = { lat: 53.96, lon: -1.08, address: 'York' };
    const { id } = store.add(testPlace({ name: 'In York', location: york }));
    store.add(testPlace({ name: 'A long way off', location: { ...york, lat: 50 } }));
    await signIn();
    finds(
      nominatimPlace({ name: 'York', lat: '53.95', lon: '-1.08', address: { country_code: 'gb' } }),
      nominatimPlace({ name: 'New York', lat: '40.7', lon: '-74' }),
    );
    await visit('/days-out');
    expect(cards()).toEqual(['A long way off', 'In York']);
    type('#near-query', 'York');
    button('app-near-bar', 'Search').click();
    await vi.waitFor(() => expect(el('.results')).not.toBeNull());
    button('.results', 'York').click();
    await vi.waitFor(() => expect(active()?.id).toBe('near-clear'));
    expect(el('.near-now').textContent).toContain('York');
    expect(cards()).toEqual(['In York', 'A long way off']);
    expect(el('.card').textContent).toContain('Less than a mile away');

    await visit(`/days-out/${id}`);
    await visit('/days-out');
    expect(cards()).toEqual(['In York', 'A long way off']);
    el('#near-clear').click();
    await vi.waitFor(() => expect(active()?.id).toBe('near-query'));
    expect(cards()).toEqual(['A long way off', 'In York']);
  });

  it('looks near where someone is, or says why it can’t', async () => {
    store.add(testPlace());
    await visit('/days-out');
    const locate = vi.spyOn(navigator.geolocation, 'getCurrentPosition');
    locate.mockImplementationOnce((_found, failed) =>
      failed!({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
    );
    el('#near-me').click();
    await fixture.whenStable();
    expect(el('app-near-bar [role=alert]').textContent).toContain("isn't allowed");

    locate.mockImplementationOnce((found) =>
      found({ coords: { latitude: 54, longitude: -1 } } as GeolocationPosition),
    );
    el('#near-me').click();
    await vi.waitFor(() => expect(active()?.id).toBe('near-clear'));
    expect(el('.near-now').textContent).toContain('where you are');

    // Found only once a town has been chosen instead: too late
    el('#near-clear').click();
    await fixture.whenStable();
    let late = (_at: GeolocationPosition) => undefined as void;
    locate.mockImplementationOnce((found) => void (late = found));
    el('#near-me').click();
    await signIn();
    finds(nominatimPlace({ name: 'York', address: {} }));
    await vi.waitFor(() => expect(el('#near-query')).not.toBeNull());
    type('#near-query', 'York');
    button('app-near-bar', 'Search').click();
    await vi.waitFor(() => expect(el('.near-now')?.textContent).toContain('York'));
    late({ coords: { latitude: 54, longitude: -1 } } as GeolocationPosition);
    await fixture.whenStable();
    expect(el('.near-now').textContent).toContain('York');
  });

  it('says why a search found nothing, keeping focus on it', async () => {
    store.add(testPlace());
    await signIn();
    const post = finds();
    await visit('/days-out');
    type('#near-query', 'Nowhereville');
    button('app-near-bar', 'Search').click();
    await vi.waitFor(() => expect(active()?.id).toBe('near-query'));
    expect(el('#near-query-error').textContent).toContain('Nothing found for "Nowhereville"');
    expect(el('app-place-search [aria-live]').textContent).toContain('Nothing found');

    post.mockRejectedValue(new ServerCallFailed('busy'));
    type('#near-query', 'York');
    button('app-near-bar', 'Search').click();
    await vi.waitFor(() => expect(el('#near-query-error').textContent).toContain('busy just now'));
  });

  it('filters the list, and clears the filters', async () => {
    store.add(testPlace({ name: 'Woods' }));
    store.addVisit(store.add(testPlace({ name: 'Zoo' })).id, testVisit());
    await visit('/days-out');
    const status = el<HTMLSelectElement>('#place-status');
    status.value = 'been';
    status.dispatchEvent(new Event('input'));
    status.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(cards()).toEqual(['Zoo']);
    type('#place-search', 'woods');
    await fixture.whenStable();
    expect(cards()).toEqual([]);
    button('.empty-state', 'Clear filters').click();
    await fixture.whenStable();
    expect(cards()).toEqual(['Zoo', 'Woods']);
    expect(active()?.id).toBe('place-search-open');
  });

  it('ignores a search answered after the sheet it was in has closed', async () => {
    await signIn();
    let answer = (_places: unknown) => undefined as void;
    vi.spyOn(TestBed.inject(ServerFunctions), 'post').mockReturnValue(
      new Promise((resolve) => (answer = resolve)),
    );
    await visit('/days-out');
    button('.page-header', 'Add place').click();
    await fixture.whenStable();
    type('#place-find', 'zoo');
    button('app-place-search', 'Search').click();
    const closed = new Promise((resolve) => el('.place-sheet').addEventListener('close', resolve));
    button('.place-sheet', 'Cancel').click();
    await closed;
    await fixture.whenStable();

    button('.page-header', 'Add place').click();
    await fixture.whenStable();
    expect(el<HTMLInputElement>('#place-find').value).toBe('');
    type('#place-name', 'Beach');
    answer({ places: [nominatimPlace()] });
    await new Promise((resolve) => setTimeout(resolve));
    await fixture.whenStable();
    expect(el('.address')).toBeNull();
    expect(el<HTMLInputElement>('#place-name').value).toBe('Beach');
    expect(el<HTMLInputElement>('#place-area').value).toBe('');
  });

  it('replaces what a wrong place filled in, but not what someone wrote', async () => {
    await signIn();
    const post = finds(nominatimPlace());
    await visit('/days-out');
    button('.page-header', 'Add place').click();
    await fixture.whenStable();
    type('#place-find', 'wildlife');
    button('app-place-search', 'Search').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-location-remove'));
    type('#place-area', 'Near Grandma');
    el('#place-location-remove').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-find'));

    post.mockResolvedValue({ places: [nominatimPlace({ name: 'Peak Wildlife Park' })] });
    type('#place-find', 'peak wildlife');
    button('app-place-search', 'Search').click();
    await vi.waitFor(() =>
      expect(el<HTMLInputElement>('#place-name').value).toBe('Peak Wildlife Park'),
    );
    expect(el<HTMLInputElement>('#place-area').value).toBe('Near Grandma');
  });

  it('keeps a visit being written when another phone deletes the place', async () => {
    const place = store.add(testPlace());
    await visit(`/days-out/${place.id}`);
    button('.page-header', 'Add a visit').click();
    await fixture.whenStable();
    el<HTMLInputElement>('.visit-sheet input[value="4"]').click();
    store.remove(place);
    await fixture.whenStable();
    button('.visit-sheet', 'Add visit').click();
    await vi.waitFor(() => expect(store.summaries()[0]?.rating).toBe(4));
    expect(store.summaries()[0].place.name).toBe('Bolton Abbey');
  });
});
