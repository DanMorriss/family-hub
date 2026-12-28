import { DestroyRef, InjectionToken, inject } from '@angular/core';
import type * as Leaflet from 'leaflet';
import { Point } from '../../core/days-out-models';
import { prefersReducedMotion } from '../../shared/spring';
import { TILE_URL } from './map-tiles';

/** The map's pictures; tests give their own, so as not to call the real server. */
export const MAP_TILES = new InjectionToken<string>('map tiles', { factory: () => TILE_URL });

export const MAP_PROBLEM = "Couldn't load the map. Check your connection and try again.";

/** Leaflet with the map it's drawing. */
export interface MapCanvas {
  L: typeof Leaflet;
  map: Leaflet.Map;
}

const CREDIT =
  '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">' +
  'OpenStreetMap contributors<span class="visually-hidden"> (opens in a new tab)</span></a>';

/** Where the map opens with nothing to show: the British Isles. */
const HOME: Leaflet.LatLngTuple = [54.5, -4];

/**
 * A way to draw a map in an element, removed again with the component. Leaflet is only
 * downloaded when the first map is drawn. Resolves to null if the component has gone by then.
 * Call it in a component's field initialisers, as it uses inject().
 */
export function mapDrawer() {
  const tiles = inject(MAP_TILES);
  let drawn: (() => void) | null = null;
  let gone = false;
  inject(DestroyRef).onDestroy(() => {
    gone = true;
    drawn?.();
  });

  return async (element: HTMLElement): Promise<MapCanvas | null> => {
    const L = await import('leaflet/dist/leaflet-src.esm.js');
    if (gone) return null;
    const still = prefersReducedMotion();
    const map = L.map(element, {
      zoomAnimation: !still,
      fadeAnimation: !still,
      markerZoomAnimation: !still,
      inertia: !still,
    }).setView(HOME, 5);
    if (still) {
      // The arrow keys and moving to a pin glide whatever the options above say
      const panBy = map.panBy.bind(map);
      map.panBy = (offset, options) => panBy(offset, { ...options, animate: false });
    }
    map.attributionControl.setPrefix(false);
    L.tileLayer(tiles, { maxZoom: 19, attribution: CREDIT }).addTo(map);
    // Its arrow keys start on focus, which may have come while it was loading
    if (element.ownerDocument.activeElement === element) map.fire('focus');
    // Leaflet only notices the window changing size. Told when it hasn't, as when this starts
    // watching, it would lose the exact middle of the map.
    const resized = new ResizeObserver(() => {
      const { x, y } = map.getSize();
      if (x !== element.clientWidth || y !== element.clientHeight)
        map.invalidateSize({ animate: false });
    });
    resized.observe(element);
    drawn = () => {
      resized.disconnect();
      // Left part way through a zoom, Leaflet would finish it on a map that has gone
      (map as unknown as { _animatingZoom: boolean })._animatingZoom = false;
      map.remove();
    };
    return { L, map };
  };
}

/** Shows all of the points, no closer than `maxZoom`; with none, the map is left as it is. */
export function showPoints({ L, map }: MapCanvas, points: readonly Point[], maxZoom: number): void {
  if (points.length === 1) {
    // Exactly there, where fitting is only to the nearest dot
    map.setView([points[0].lat, points[0].lon], maxZoom, { animate: false });
  } else if (points.length) {
    map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lon])), {
      padding: [40, 40],
      maxZoom,
      animate: false,
    });
  }
}
