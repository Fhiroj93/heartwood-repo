import { onFrame, prefersCalm, Spring } from "../motion/ticker";
import type { Wood } from "./grow";
import type { View } from "./painter";
import { drawSlice } from "./shared";

const ZOOM = 3.1;
const GAP = 18;

export interface LensParts {
  lens: HTMLElement;
  glass: HTMLCanvasElement;
  sign: HTMLElement;
}

/** Room on the first screen, in CSS pixels. `signFollows` is false on small screens, where the sign has a fixed place. */
export interface LensRoom {
  /** Where the text ends. The sign never covers it. */
  left: number;
  width: number;
  height: number;
  radius: number;
  signFollows: boolean;
}

/** The hand lens and the sign beside it. Both hang on springs, so they arrive a moment after the pointer. */
export class Lens {
  private readonly x = new Spring(0, 26);
  private readonly y = new Spring(0, 26);
  private readonly open = new Spring(0, 15);
  private readonly signX = new Spring(0, 15);
  private readonly signY = new Spring(0, 15);
  private readonly ink: CanvasRenderingContext2D | null;
  private room: LensRoom = { left: 0, width: 0, height: 0, radius: 0, signFollows: true };
  private signSize = { width: 280, height: 120 };
  private stopMoving: (() => void) | null = null;

  constructor(
    private readonly parts: LensParts,
    private readonly scene: () => { view: View; wood: Wood } | null,
  ) {
    this.ink = parts.glass.getContext("2d");
  }

  get place() {
    return { x: this.x.target, y: this.y.target };
  }

  get isOpen() {
    return this.open.target === 1;
  }

  fit(room: LensRoom) {
    this.room = room;
    this.move();
  }

  signChanged(width: number, height: number) {
    this.signSize = { width, height };
    this.aimSign();
    this.move();
  }

  to(x: number, y: number) {
    const wasOpen = this.isOpen;
    this.x.target = x;
    this.y.target = y;
    this.open.target = 1;
    this.aimSign();
    if (!wasOpen || prefersCalm()) {
      // It opens where it is needed and does not fly in from its last place.
      for (const spring of [this.x, this.y, this.signX, this.signY]) spring.jump(spring.target);
      if (prefersCalm()) this.open.jump(1);
    }
    this.move();
  }

  close(atOnce = false) {
    if (atOnce) this.open.jump(0);
    this.open.target = 0;
    this.move();
  }

  /** The wood under the glass has changed, because it was turned or the light has moved. */
  refresh() {
    if (this.open.value > 0) this.move();
  }

  stop() {
    this.stopMoving?.();
    this.stopMoving = null;
  }

  /** The sign hangs beside the lens, or under it when the window is too narrow for that. */
  private aimSign() {
    const { left, width, height, radius } = this.room;
    const { width: wide, height: high } = this.signSize;
    const [x, y, away] = [this.x.target, this.y.target, radius + GAP];
    const isRight = x + away + wide < width - 16;
    if (isRight || x - away - wide > left) {
      this.signX.target = isRight ? x + away : x - away - wide;
      this.signY.target = Math.min(height - high - 16, Math.max(84, y - high * 0.5));
    } else {
      this.signX.target = Math.max(left, Math.min(width - wide - 16, x - wide * 0.5));
      this.signY.target = y + away + high < height - 16 ? y + away : y - away - high;
    }
  }

  private move() {
    this.stopMoving ??= onFrame((ms) => {
      const isMoving = [this.x.step(ms), this.y.step(ms), this.open.step(ms, 0.002), this.signX.step(ms), this.signY.step(ms)].some(Boolean);
      this.draw();
      if (!isMoving) this.stopMoving = null;
      return isMoving;
    });
  }

  private draw() {
    const { lens, glass, sign } = this.parts;
    const { radius, signFollows } = this.room;
    const open = this.open.value;
    lens.style.transform = `translate3d(${this.x.value - radius}px, ${this.y.value - radius}px, 0) scale(${open})`;
    lens.style.visibility = open > 0.01 ? "visible" : "hidden";
    sign.style.transform = signFollows ? `translate3d(${this.signX.value}px, ${this.signY.value}px, 0)` : "";
    sign.style.opacity = String(Math.min(1, open * 1.4));
    const scene = open > 0.01 ? this.scene() : null;
    if (!scene || !this.ink || !radius) return;

    const { view, wood } = scene;
    const density = Math.min(devicePixelRatio, 2);
    const size = Math.round(radius * 2 * density);
    if (glass.width !== size) glass.width = glass.height = size;
    const middle = size / 2;
    const ratio = density / view.density;
    drawSlice(
      this.ink,
      {
        ...view,
        width: size,
        height: size,
        density,
        x: view.x * ratio - this.x.value * density + middle,
        y: view.y * ratio - this.y.value * density + middle,
        scale: view.scale * ratio,
        lens: { x: middle, y: middle, radius: middle, zoom: ZOOM, open: 1 },
      },
      wood,
    );
  }
}
