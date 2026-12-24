/**
 * One frame loop for the whole page. It stops by itself when nobody needs it,
 * and the browser pauses it when the tab is hidden.
 */
export type Frame = (ms: number) => boolean | void;

/** After a hidden tab or a long pause, things must go on from where they were and not jump. */
const LONGEST_STEP = 120;
const frames = new Set<Frame>();
let request = 0;
let last = 0;

function loop(now: number) {
  // The first frame can carry a time from just before `onFrame` was called, and time must not run backwards.
  const ms = Math.max(0, Math.min(LONGEST_STEP, now - last));
  last = now;
  for (const frame of [...frames]) if (frame(ms) === false) frames.delete(frame);
  request = frames.size ? requestAnimationFrame(loop) : 0;
}

/** Calls `frame` on every frame until it returns false or the returned function is called. */
export function onFrame(frame: Frame): () => void {
  frames.add(frame);
  if (!request) {
    last = performance.now();
    request = requestAnimationFrame(loop);
  }
  return () => void frames.delete(frame);
}

/** Runs `step` with 0 to 1 over `ms`. Resolves to false when it was stopped before the end. */
export function run(ms: number, step: (t: number) => void, signal?: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    let done = 0;
    onFrame((passed) => {
      if (signal?.aborted) {
        resolve(false);
        return false;
      }
      done += passed / Math.max(1, ms);
      step(Math.min(1, done));
      if (done < 1) return true;
      resolve(true);
      return false;
    });
  });
}

/** Slow, fast, slow, without a jolt at either end. */
export const glide = (t: number) => t * t * t * (10 + t * (6 * t - 15));
export const settle = (t: number) => 1 - Math.pow(1 - t, 3);

export const prefersCalm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A critically damped spring: quick at first, and never past its target. Exact for any length of a frame. */
export class Spring {
  speed = 0;
  target: number;

  constructor(
    public value: number,
    private readonly quickness: number,
  ) {
    this.target = value;
  }

  jump(value: number) {
    this.value = this.target = value;
    this.speed = 0;
  }

  /** Returns true while it moves by more than `still`. */
  step(ms: number, still = 0.05): boolean {
    const seconds = ms / 1000;
    const away = this.value - this.target;
    const push = (this.speed + this.quickness * away) * seconds;
    const fade = Math.exp(-this.quickness * seconds);
    this.value = this.target + (away + push) * fade;
    this.speed = (this.speed - this.quickness * push) * fade;
    if (Math.abs(this.value - this.target) > still || Math.abs(this.speed) > still * 20) return true;
    this.jump(this.target);
    return false;
  }
}
