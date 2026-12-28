import {
  Component,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type * as Leaflet from 'leaflet';
import { ListedPlace } from '../../core/days-out';
import { focusAfterRender } from '../../shared/focus-heading';
import { Near } from './days-out-view';
import { MAP_PROBLEM, MapCanvas, mapDrawer, showPoints } from './map-canvas';
import { PlaceCard } from './place-card';

/** How many of the nearest places the map opens wide enough to show. */
const NEAREST_SHOWN = 5;

/** The places on a map, each a pin with its rating. Choosing one shows its card below. */
@Component({
  selector: 'app-places-map',
  imports: [PlaceCard],
  template: `
    <div #mapEl class="map places-map" role="region" aria-label="Map of days out"></div>
    @if (problem()) {
      <p class="error" role="alert">{{ problem() }}</p>
    }
    @if (chosen(); as item) {
      <ul class="card-list chosen" aria-label="Chosen on the map">
        <li appPlaceCard [item]="item"></li>
      </ul>
    } @else if (canvas() && located().length) {
      <p class="hint">Choose a pin to see how it was.</p>
    }
    @if (missing(); as count) {
      <p class="hint">
        {{ count === 1 ? "1 place isn't" : count + " places aren't" }} on the map, with no location.
        Edit a place to add one.
      </p>
    }
  `,
  styles: `
    .places-map {
      /* Leaves some of the page either side to scroll it by */
      height: min(60dvh, 36rem);
      min-height: 16rem;
      /* Clear of the header and the phone tab bar when brought into view */
      scroll-margin-block: 1rem 6rem;
    }

    .chosen {
      margin-top: 1rem;
    }
  `,
})
export class PlacesMap {
  /** In the order to list them: nearest first when `near` is set. */
  readonly items = input.required<readonly ListedPlace[]>();
  readonly near = input.required<Near | null>();

  private readonly draw = mapDrawer();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly focusFirst = focusAfterRender();
  private readonly canvasEl = viewChild.required<ElementRef<HTMLElement>>('mapEl');
  protected readonly canvas = signal<MapCanvas | null>(null);
  protected readonly problem = signal('');

  protected readonly located = computed(() => this.items().filter((i) => i.place.location));
  protected readonly missing = computed(() => this.items().length - this.located().length);
  private readonly chosenId = signal<string | null>(null);
  protected readonly chosen = computed(() =>
    this.located().find((i) => i.place.id === this.chosenId()),
  );

  private pins: Leaflet.LayerGroup | null = null;
  /** What the map was last moved to show, so a change synced in doesn't move it. */
  private showing = '';

  constructor() {
    afterNextRender(async () => {
      try {
        this.canvas.set(await this.draw(this.canvasEl().nativeElement));
      } catch {
        this.problem.set(MAP_PROBLEM);
      }
    });
    effect(() => {
      const canvas = this.canvas();
      if (!canvas) return;
      this.drawPins(canvas);
      this.moveTo(canvas);
    });
    effect(() => {
      const id = this.chosen()?.place.id;
      if (!this.canvas()) return;
      for (const pin of this.host.querySelectorAll<HTMLElement>('.map-pin')) {
        pin.classList.toggle('chosen', pin.dataset['place'] === id);
      }
    });
  }

  private drawPins({ L, map }: MapCanvas): void {
    // Drawn again on any change, so whichever has focus needs it back
    const focused = (this.host.querySelector('.map-pin:focus') as HTMLElement | null)?.dataset[
      'place'
    ];
    this.pins?.remove();
    this.pins = L.layerGroup().addTo(map);
    const near = this.near();
    if (near) {
      const icon = L.divIcon({ className: 'map-here', iconSize: [20, 20] });
      L.marker([near.lat, near.lon], { icon, interactive: false, keyboard: false }).addTo(
        this.pins,
      );
    }
    for (const { place, rating } of this.located()) {
      const { lat, lon } = place.location!;
      const icon = L.divIcon({
        className: rating === null ? 'map-pin want' : 'map-pin',
        html: pinLabel(place.name, rating),
        iconSize: [48, 44],
        iconAnchor: [24, 44],
      });
      // The best rated on top
      const marker = L.marker([lat, lon], { icon, zIndexOffset: (rating ?? 0) * 1000 });
      marker.on('click', () => this.choose(place.id)).addTo(this.pins);
      const pin = marker.getElement()!;
      pin.dataset['place'] = place.id;
      pin.addEventListener('keydown', (event) => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        event.preventDefault();
        this.choose(place.id);
      });
      if (place.id === focused) pin.focus({ preventScroll: true });
    }
    // Its place has gone
    if (focused && !this.host.contains(this.host.ownerDocument.activeElement)) {
      map.getContainer().focus({ preventScroll: true });
    }
  }

  private moveTo(canvas: MapCanvas): void {
    const near = this.near();
    const located = this.located();
    const showing = JSON.stringify([near, located.map((i) => i.place.id).sort()]);
    if (showing === this.showing) return;
    this.showing = showing;
    const places = (near ? located.slice(0, NEAREST_SHOWN) : located).map((i) => i.place.location!);
    showPoints(canvas, near ? [near, ...places] : places, 13);
  }

  private choose(id: string): void {
    this.chosenId.set(id);
    this.focusFirst(this.host, '.chosen a');
  }
}

/** Built as elements, never as HTML, as the name is whatever someone wrote. */
function pinLabel(name: string, rating: number | null): HTMLElement {
  const label = document.createElement('span');
  label.className = 'pin-label';
  const spoken = document.createElement('span');
  spoken.className = 'visually-hidden';
  const score = rating === null ? '' : String(Math.round(rating * 10) / 10);
  spoken.textContent = score ? `${name}, ${score} out of 5 stars` : `${name}, want to go`;
  const shown = document.createElement('span');
  shown.ariaHidden = 'true';
  shown.textContent = score ? `${score}★` : 'Go';
  label.append(spoken, shown);
  return label;
}
