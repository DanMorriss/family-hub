import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter, withComponentInputBinding } from '@angular/router';
import { cdp, userEvent } from 'vitest/browser';
import { App } from '../../app';
import { routes } from '../../app.routes';
import { DaysOutStore } from '../../core/days-out-store';
import { at, provideTestTiles, testPlace, testVisit } from '../../testing/days-out';
import { DaysOutView } from './days-out-view';

describe('Days out map', () => {
  let fixture: ComponentFixture<App>;
  let store: DaysOutStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [provideRouter(routes, withComponentInputBinding()), provideTestTiles()],
    });
    fixture = TestBed.createComponent(App);
    store = TestBed.inject(DaysOutStore);
  });

  const page = () => fixture.nativeElement as HTMLElement;
  const el = <T extends HTMLElement = HTMLElement>(selector: string) =>
    page().querySelector<T>(selector)!;
  const button = (within: string, text: string) =>
    [...el(within).querySelectorAll('button')].find((b) => b.textContent.trim().startsWith(text))!;
  const pins = () => [...page().querySelectorAll<HTMLElement>('.map-pin')];
  const names = () => pins().map((p) => p.querySelector('.visually-hidden')!.textContent);
  const active = () => document.activeElement;
  const press = (on: Element, key: string) =>
    on.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));

  async function visit(url: string): Promise<void> {
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();
  }

  async function showMap(): Promise<void> {
    await visit('/days-out');
    button('.view-switch', 'Map').click();
    await vi.waitFor(() => expect(el('.leaflet-tile-pane')).not.toBeNull());
    await fixture.whenStable();
  }

  it('shows the places as pins with their ratings, and the chosen one below', async () => {
    const zoo = store.add(testPlace({ name: 'Zoo', location: at(53.5, -1) }));
    store.addVisit(zoo.id, testVisit({ rating: 4 }));
    store.addVisit(zoo.id, testVisit({ rating: 5 }));
    const woods = store.add(testPlace({ name: '<b>Woods</b>', location: at(54, -1.9) }));
    store.add(testPlace({ name: 'Somewhere' }));
    await showMap();

    expect(names()).toEqual(['Zoo, 4.5 out of 5 stars', '<b>Woods</b>, want to go']);
    expect(pins()[0].textContent).toContain('4.5★');
    expect(el('app-places-map').textContent).toContain("1 place isn't on the map");
    expect(el('.leaflet-control-attribution').textContent).toContain('OpenStreetMap');

    pins()[0].click();
    await vi.waitFor(() => expect(active()?.textContent).toBe('Zoo'));
    expect(active()?.getAttribute('href')).toBe(`/days-out/${zoo.id}`);
    expect(pins()[0].classList).toContain('chosen');

    press(pins()[1], 'Enter');
    await vi.waitFor(() => expect(active()?.getAttribute('href')).toBe(`/days-out/${woods.id}`));
    expect(page().querySelectorAll('.map-pin.chosen').length).toBe(1);
  });

  it('follows the filters, and stays on the map on coming back', async () => {
    const zoo = store.add(testPlace({ name: 'Zoo', type: 'animals', location: at(53.5, -1) }));
    store.add(testPlace({ name: 'Woods', type: 'nature', location: at(54, -1.9) }));
    await showMap();
    TestBed.inject(DaysOutView).filters.update((f) => ({ ...f, type: 'animals' }));
    await fixture.whenStable();
    expect(names()).toEqual(['Zoo, want to go']);

    await visit(`/days-out/${zoo.id}`);
    await visit('/days-out');
    await vi.waitFor(() => expect(pins().length).toBe(1));
    button('.view-switch', 'List').click();
    await fixture.whenStable();
    expect(el('app-places-map')).toBeNull();
  });

  it('shows where someone is looking near, with the nearest places in view', async () => {
    for (const [name, lat] of Object.entries({ A: 53.1, B: 53.2, C: 53.3, D: 53.4, E: 53.5 })) {
      store.add(testPlace({ name, location: at(lat, -1) }));
    }
    store.add(testPlace({ name: 'Far', location: at(43, 5) }));
    TestBed.inject(DaysOutView).near.set({ lat: 53, lon: -1, label: 'where you are' });
    await showMap();
    await vi.waitFor(() => expect(pins().length).toBe(6));
    const map = el('.map').getBoundingClientRect();
    const seen = (pin: Element) => {
      const { left, bottom } = pin.getBoundingClientRect();
      return left > map.left && left < map.right && bottom > map.top && bottom < map.bottom + 1;
    };
    expect(seen(el('.map-here'))).toBe(true);
    expect(pins().map(seen)).toEqual([true, true, true, true, true, false]);
  });

  it('keeps focus on a pin when a change comes in', async () => {
    const zoo = store.add(testPlace({ name: 'Zoo', location: at(53.5, -1) }));
    await showMap();
    pins()[0].focus();
    store.addVisit(zoo.id, testVisit({ rating: 3 }));
    await fixture.whenStable();
    expect(names()).toEqual(['Zoo, 3 out of 5 stars']);
    expect(active()).toBe(pins()[0]);
    store.remove(store.summaries()[0].place);
    store.add(testPlace({ name: 'Woods', location: at(54, -1.9) }));
    await fixture.whenStable();
    expect(names()).toEqual(['Woods, want to go']);
    expect(active()).toBe(el('.map'));
  });

  it('nudges a pin at once under reduced motion, keeping its address', async () => {
    const reduce = (value: string) =>
      cdp().send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }],
      });
    await reduce('reduce');
    onTestFinished(async () => void (await reduce('')));
    const zoo = store.add(testPlace({ name: 'Zoo', location: at(53.5, -1) }));
    await visit(`/days-out/${zoo.id}`);
    el('#edit-place').click();
    await fixture.whenStable();
    el('#place-pin').click();
    await vi.waitFor(() => expect(button('app-pin-picker', 'Use this spot')).toBeDefined());
    await userEvent.keyboard('{ArrowUp}');
    expect(el('.leaflet-map-pane').className).not.toContain('leaflet-pan-anim');
    button('app-pin-picker', 'Use this spot').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-pin'));
    expect(el('.address').textContent).toBe('Somewhere');
    button('.place-sheet', 'Save').click();
    const saved = () => store.summaries()[0].place.location!;
    await vi.waitFor(() => expect(saved().lat).toBeGreaterThan(53.5001));
    expect(saved().address).toBe('Somewhere');
  });

  it('puts a pin on the map for somewhere with no address, and moves it', async () => {
    store.add(testPlace({ name: 'Zoo', location: at(53.5, -1) }));
    await visit('/days-out');
    button('.page-header', 'Add place').click();
    await fixture.whenStable();
    el<HTMLInputElement>('#place-name').value = 'Secret beach';
    el('#place-name').dispatchEvent(new Event('input'));

    el('#place-pin').click();
    await vi.waitFor(() => expect(button('app-pin-picker', 'Use this spot')).toBeDefined());
    expect(active()?.id).toBe('pin-map');
    // Nothing else can be saved or typed until the spot's chosen
    expect(el('#place-name').checkVisibility()).toBe(false);
    button('app-pin-picker', 'Back').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-pin'));
    expect(el('.address')).toBeNull();

    // It opens around the places already saved
    el('#place-pin').click();
    await vi.waitFor(() => expect(button('app-pin-picker', 'Use this spot')).toBeDefined());
    button('app-pin-picker', 'Use this spot').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-pin'));
    expect(el('.address').textContent).toBe('Pin at 53.5, -1');
    expect(el<HTMLInputElement>('#place-name').value).toBe('Secret beach');

    button('.place-sheet', 'Add place').click();
    const saved = () => store.summaries().find((s) => s.place.name === 'Secret beach')?.place;
    await vi.waitFor(() => expect(saved()?.location).not.toBeUndefined());
    expect(saved()!.location).toMatchObject({ lat: 53.5, lon: -1 });

    await vi.waitFor(() => expect(el('#edit-place')).not.toBeNull());
    el('#edit-place').click();
    await fixture.whenStable();
    el('#place-pin').click();
    await vi.waitFor(() => expect(button('app-pin-picker', 'Use this spot')).toBeDefined());
    expect(active()?.id).toBe('pin-map');
    // A real key press, as Leaflet reads what a made-up one doesn't have
    await userEvent.keyboard('{ArrowUp}');
    // The map glides a step before it's still
    await vi.waitFor(() => {
      expect(el('.leaflet-map-pane').className).not.toContain('leaflet-pan-anim');
    });
    button('app-pin-picker', 'Use this spot').click();
    await vi.waitFor(() => expect(active()?.id).toBe('place-pin'));
    button('.place-sheet', 'Save').click();
    await vi.waitFor(() => expect(saved()!.location!.lat).toBeGreaterThan(53.5001));
  });
});
