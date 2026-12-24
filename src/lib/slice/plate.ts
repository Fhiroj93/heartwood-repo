import { onFrame, prefersCalm, Spring } from "../motion/ticker";
import { distanceAt, type Wood } from "./grow";
import { DAY, drawSlice, NIGHT } from "./shared";

/** A round picture that looks at one place in the wood through a microscope. It goes deeper while its chapter scrolls past. */
export interface PlateSpot {
  /** Which wood to look at: 0 is the middle, 1 is the bark. */
  age: number;
  angle: number;
  /** Magnification at the beginning and at the end of the chapter. 1 shows the whole slice. */
  from: number;
  to: number;
}

export class Plate {
  private readonly ink: CanvasRenderingContext2D | null;
  private readonly life = new AbortController();
  private readonly depth = new Spring(0, 7);
  private readonly sight: IntersectionObserver;
  private readonly resize: ResizeObserver;
  private isVisible = false;
  private isMoving = false;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    /** The chapter whose way through the window decides how deep the plate looks. */
    private readonly chapter: HTMLElement,
    private readonly wood: Wood,
    private readonly spot: PlateSpot,
    private isNight: boolean,
  ) {
    this.ink = canvas.getContext("2d");
    this.sight = new IntersectionObserver(([entry]) => {
      this.isVisible = entry.isIntersecting;
      if (this.isVisible) this.look(true);
    }, { rootMargin: "120px" });
    this.sight.observe(canvas);
    this.resize = new ResizeObserver(() => this.look(true));
    this.resize.observe(canvas);
    addEventListener("scroll", () => this.look(), { passive: true, signal: this.life.signal });
  }

  stop() {
    this.life.abort();
    this.sight.disconnect();
    this.resize.disconnect();
  }

  setNight(isNight: boolean) {
    this.isNight = isNight;
    this.look(true);
  }

  private look(mustDraw = false) {
    if (!this.isVisible) return;
    const { top, height } = this.chapter.getBoundingClientRect();
    const way = Math.min(1, Math.max(0, (innerHeight * 0.75 - top) / Math.max(1, height)));
    this.depth.target = way;
    if (prefersCalm()) this.depth.jump(0.7);
    if (mustDraw) this.draw();
    if (this.isMoving || (Math.abs(this.depth.value - this.depth.target) < 0.001 && !mustDraw)) return;
    this.isMoving = true;
    onFrame((ms) => {
      const goesOn = !this.life.signal.aborted && this.isVisible && this.depth.step(ms, 0.0006);
      if (goesOn) this.draw();
      this.isMoving = goesOn;
      return goesOn;
    });
  }

  private draw() {
    const { canvas, ink, wood, spot } = this;
    const width = canvas.clientWidth;
    if (!ink || !width || !wood.rings.list.length) return;
    const density = Math.min(devicePixelRatio, 1.6);
    const size = Math.round(width * density);
    if (canvas.width !== size) canvas.width = canvas.height = size;
    const way = this.depth.value;
    const angle = spot.angle + way * 0.22;
    // Equal steps feel even when each one makes the picture larger by the same share.
    const scale = (size / 2) * spot.from * (spot.to / spot.from) ** way;
    const distance = distanceAt(wood, angle, spot.age) * scale;
    drawSlice(
      ink,
      { width: size, height: size, density, x: size / 2 - Math.cos(angle) * distance, y: size / 2 - Math.sin(angle) * distance, scale, turn: 0, grown: 1, ground: 1, ...(this.isNight ? { ...NIGHT, night: 0.55 } : DAY) },
      wood,
    );
  }
}
