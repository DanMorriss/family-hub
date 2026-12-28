import {
  Component,
  ElementRef,
  afterNextRender,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Point } from '../../core/days-out-models';
import { MAP_PROBLEM, MapCanvas, mapDrawer, showPoints } from './map-canvas';

/** About a metre. */
const rounded = (degrees: number) => Math.round(degrees * 1e5) / 1e5;

/**
 * Picks a spot by moving the map under a pin that stays in the middle, which a finger doesn't
 * cover and the arrow keys can do too.
 */
@Component({
  selector: 'app-pin-picker',
  template: `
    <p id="pin-help" class="help">
      Move the map until the pin is on the spot. With a keyboard, move it with the arrow keys, and
      zoom with the + and − buttons.
    </p>
    <div class="frame">
      <div
        #mapEl
        id="pin-map"
        class="map pin-map"
        tabindex="0"
        role="application"
        aria-label="Map to put a pin on"
        aria-describedby="pin-help"
      ></div>
      <svg class="pin" viewBox="0 0 24 32" aria-hidden="true">
        <path d="M12 31C12 31 23 19 23 11.5a11 11 0 1 0-22 0C1 19 12 31 12 31Z" />
        <circle cx="12" cy="11.5" r="4" />
      </svg>
    </div>
    @if (problem()) {
      <p class="error" role="alert">{{ problem() }}</p>
    }
    <div class="sheet-actions">
      <button type="button" class="button" (click)="cancelled.emit()">Back</button>
      @if (canvas()) {
        <button type="button" class="button primary" (click)="use()">Use this spot</button>
      }
    </div>
  `,
  styles: `
    .help {
      margin: 0 0 0.75rem;
    }

    .frame {
      position: relative;
      margin-bottom: 1rem;
    }

    .pin-map {
      height: min(50dvh, 26rem);
      min-height: 14rem;
    }

    /* Its point is on the middle of the map */
    .pin {
      position: absolute;
      left: 50%;
      top: 50%;
      width: 2.25rem;
      height: 3rem;
      translate: -50% -97%;
      pointer-events: none;
      fill: var(--primary);
      stroke: var(--surface);
      stroke-width: 1.5;
    }

    .pin circle {
      fill: var(--on-primary);
      stroke: none;
    }
  `,
})
export class PinPicker {
  /** What to open showing, no closer than `zoom`. */
  readonly start = input.required<readonly Point[]>();
  readonly zoom = input.required<number>();
  readonly picked = output<Point>();
  readonly cancelled = output<void>();

  private readonly draw = mapDrawer();
  private readonly canvasEl = viewChild.required<ElementRef<HTMLElement>>('mapEl');
  protected readonly canvas = signal<MapCanvas | null>(null);
  protected readonly problem = signal('');

  constructor() {
    afterNextRender(async () => {
      const element = this.canvasEl().nativeElement;
      element.focus();
      try {
        const canvas = await this.draw(element);
        if (!canvas) return;
        showPoints(canvas, this.start(), this.zoom());
        this.canvas.set(canvas);
      } catch {
        this.problem.set(MAP_PROBLEM);
      }
    });
  }

  protected use(): void {
    const at = this.canvas()?.map.getCenter().wrap();
    if (at) this.picked.emit({ lat: rounded(at.lat), lon: rounded(at.lng) });
  }
}
