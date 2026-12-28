import { REDUCED_MOTION } from './media';

/**
 * Springs in Apple's terms: `dampingRatio` 1 settles without overshoot, lower overshoots;
 * `response` is roughly how quickly it gets there, in seconds. Ratios over 1 are treated as 1. A spring has no fixed duration,
 * and starts from wherever the value is now, at whatever speed it's moving, so it can be
 * interrupted and redirected at any moment.
 */
export interface SpringOptions {
  dampingRatio?: number;
  response?: number;
}

/** Whether the person has asked for less motion: move things by fading instead. */
export function prefersReducedMotion(): boolean {
  return matchMedia(REDUCED_MOTION).matches;
}

/**
 * Moves a value from `from` to `to`, starting at `velocity` (units per second), calling
 * `update` every frame and `done` once it has settled. Returns a function that stops it where
 * it is.
 */
export function spring(
  from: number,
  to: number,
  velocity: number,
  update: (value: number) => void,
  done: () => void,
  { dampingRatio = 1, response = 0.35 }: SpringOptions = {},
): () => void {
  const omega = (2 * Math.PI) / response;
  const zeta = Math.min(dampingRatio, 1);
  const d0 = from - to;
  const decay = zeta * omega;
  const omegaD = omega * Math.sqrt(1 - zeta * zeta);

  // Distance from the target, and speed, t seconds in
  const at = (t: number): [number, number] => {
    const e = Math.exp(-decay * t);
    if (zeta >= 1) {
      return [
        (d0 + (velocity + omega * d0) * t) * e,
        (velocity - omega * t * (velocity + omega * d0)) * e,
      ];
    }
    const b = (velocity + decay * d0) / omegaD;
    const cos = Math.cos(omegaD * t);
    const sin = Math.sin(omegaD * t);
    return [
      (d0 * cos + b * sin) * e,
      ((b * omegaD - decay * d0) * cos - (d0 * omegaD + decay * b) * sin) * e,
    ];
  };

  const start = performance.now();
  let frame = 0;
  const step = (now: number) => {
    // A busy page's first frame can be timed from before the spring started: that's its start
    const [distance, speed] = at(Math.max(0, now - start) / 1000);
    if (Math.abs(distance) < 0.5 && Math.abs(speed) < 5) {
      update(to);
      done();
      return;
    }
    update(to + distance);
    frame = requestAnimationFrame(step);
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

/**
 * Where a flick would come to rest: Apple's projection, as scrolling slows down. Used to decide
 * what a gesture meant from where it's heading, not just where the finger let go.
 */
export function project(velocity: number, decelerationRate = 0.998): number {
  return ((velocity / 1000) * decelerationRate) / (1 - decelerationRate);
}

/** Resistance past an edge: the further you pull, the less it follows. */
export function rubberband(overshoot: number, dimension: number, constant = 0.55): number {
  return (overshoot * dimension * constant) / (dimension + constant * Math.abs(overshoot));
}

/** The reverse of rubberband: how far you'd have pulled to see it moved by `moved`. */
export function unrubberband(moved: number, dimension: number, constant = 0.55): number {
  return (moved * dimension) / (constant * (dimension - Math.abs(moved)));
}

/** Follows a pointer's recent positions on one axis, to know how fast it was going on release. */
export class VelocityTracker {
  private samples: { value: number; time: number }[];

  constructor(value: number, time: number) {
    this.samples = [{ value, time }];
  }

  add(value: number, time: number): void {
    this.samples.push({ value, time });
    // Only about the last tenth of a second counts, so a pause before letting go means no
    // flick. The newest sample older than that stays, so there's always a span to measure.
    while (this.samples.length > 2 && time - this.samples[1].time >= 100) this.samples.shift();
  }

  /** Units per second, from the oldest sample kept to this final position. */
  velocity(value: number, time: number): number {
    const [first] = this.samples;
    const elapsed = (time - first.time) / 1000;
    return elapsed > 0 ? (value - first.value) / elapsed : 0;
  }
}
