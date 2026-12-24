import { onFrame, prefersCalm, Spring } from "../motion/ticker";
import { distanceAt, type Wood } from "./grow";
import { Lens, type LensParts } from "./lens";
import type { View } from "./painter";
import { DAY, drawSlice } from "./shared";

export interface SceneParts extends LensParts {
  /** Covers the whole first screen. */
  picture: HTMLCanvasElement;
  /** CSS puts it on the pith and makes it as wide as the radius, so the layout stays in the style sheet. */
  probe: HTMLElement;
  /** CSS puts it where the text ends. The bark never comes closer. */
  edge: HTMLElement;
  /** Receives the pointer and the keyboard. */
  host: HTMLElement;
  string: HTMLElement;
  tags: HTMLElement;
}

/** How small the slice is while it is still a seed. */
export const SEED = 0.02;
/** The bark lies outside the last ring. */
const BARK = 1.07;
const TURN = Math.PI * 2;

/** Measures the first screen and paints the slice: often and a little softer while things move, once and sharp at rest. */
export class Scene {
  wood: Wood | null = null;
  /** 1 for a tree, less for the young tree that stands there while people wait. */
  size = 1;
  grown = 0;
  turn = 0;
  sky = { ...DAY };
  /** The ring that is lit because somebody reads it. */
  ring: number | null = null;
  /** Sizes in pixels, angles in radians. `x` and `y` are the pith, `away` is how far the text ends from the place that CSS gave it. */
  room = { width: 0, height: 0, x: 0, y: 0, radius: 0, away: 0, string: 2.7, from: -0.7, to: -2.4, text: Math.PI };
  isVisible = true;
  readonly lens: Lens;

  private readonly ink: CanvasRenderingContext2D | null;
  private readonly push = new Spring(0, 12);
  private home = { x: 0, y: 0 };
  private readonly observers: { disconnect: () => void }[];
  private isDirty = false;
  private changedAt = 0;
  private isPainting = false;
  private quick = 1;
  private pace = 16;

  constructor(
    private readonly parts: SceneParts,
    private readonly ended: AbortSignal,
  ) {
    this.ink = parts.picture.getContext("2d");
    this.lens = new Lens(parts, () => (this.wood ? { view: this.view(1), wood: this.wood } : null));
    const resize = new ResizeObserver(() => this.measure());
    resize.observe(parts.picture);
    resize.observe(parts.probe);
    const sign = new ResizeObserver(() => this.lens.signChanged(parts.sign.offsetWidth, parts.sign.offsetHeight));
    sign.observe(parts.sign);
    const sight = new IntersectionObserver(([entry]) => {
      this.isVisible = entry.isIntersecting;
      if (this.isVisible && this.isDirty) this.changed();
    });
    sight.observe(parts.picture);
    this.observers = [resize, sign, sight];
    this.measure();
  }

  stop() {
    this.lens.stop();
    this.observers.forEach((observer) => observer.disconnect());
  }

  private measure() {
    const { picture, probe, edge } = this.parts;
    const [box, at, end, style] = [picture.getBoundingClientRect(), probe.getBoundingClientRect(), edge.getBoundingClientRect(), getComputedStyle(probe)];
    const read = (name: string, otherwise: number) => {
      const value = Number.parseFloat(style.getPropertyValue(name));
      return Number.isNaN(value) ? otherwise : value;
    };
    if (!box.width || !at.width) return;
    const { width, height } = box;
    const text = read("--text-side", Math.PI);
    const away = (end.left - at.left) * Math.cos(text) + (end.top - at.top) * Math.sin(text);
    this.home = { x: at.left - box.left, y: at.top - box.top };
    this.room = { ...this.room, width, height, radius: at.width, away, string: read("--string", 2.7), from: read("--tour-from", -0.7), to: read("--tour-to", -2.4), text };
    this.push.jump(this.wanted);
    this.settle();
    // While things move, about 1.5 million pixels are enough. At rest the picture is as sharp as the screen.
    this.quick = Math.min(this.best, Math.sqrt(1_500_000 / (width * height)));
    this.lens.fit({ left: end.left - box.left, width, height, radius: read("--lens", 90), signFollows: read("--sign-follows", 1) === 1 });
    this.changed();
  }

  /** Puts another tree in the place of the last one. */
  plant(wood: Wood, size: number, turn: number) {
    this.wood = wood;
    this.size = size;
    this.turn = turn;
    this.changed();
  }

  /** How far the slice reaches towards the text when it is turned by `turn`. 1 is its average radius. */
  reach({ outline }: Wood, turn: number): number {
    let far = 0;
    for (let side = -1.4; side <= 1.4; side += 0.07) {
      const place = ((((this.room.text + side - turn) / TURN) % 1) + 1) % 1;
      far = Math.max(far, outline[Math.floor(place * outline.length)] * Math.cos(side));
    }
    return far * BARK;
  }

  /** How far the slice has to move, so that its bark stays at the same distance from the text. */
  private get wanted() {
    const { wood, size, turn } = this;
    return wood ? this.reach(wood, turn) * this.room.radius * size - this.room.away : 0;
  }

  /** Moves the pith, and with it the area that takes the pointer. A slice that is turned gives way like a cam. */
  private settle() {
    const [x, y] = [-Math.cos(this.room.text) * this.push.value, -Math.sin(this.room.text) * this.push.value];
    this.room.x = this.home.x + x;
    this.room.y = this.home.y + y;
    this.parts.host.style.translate = `calc(-50% + ${x.toFixed(1)}px) calc(-50% + ${y.toFixed(1)}px)`;
  }

  private get best() {
    return Math.min(devicePixelRatio, 2);
  }

  private view(density: number): View {
    const { width, height, x, y, radius } = this.room;
    return {
      width: Math.round(width * density),
      height: Math.round(height * density),
      density,
      x: x * density,
      y: y * density,
      scale: radius * density * this.size,
      turn: this.turn,
      grown: this.grown,
      ground: 1,
      ...this.sky,
      pick: this.ring === null ? undefined : { ring: this.ring, strength: 1 },
    };
  }

  /** Something is different. One frame can bring many changes, but it is painted once. */
  changed() {
    this.isDirty = true;
    this.changedAt = performance.now();
    if (this.isPainting || !this.isVisible) return;
    this.isPainting = true;
    onFrame((ms) => {
      if (this.ended.aborted || !this.isVisible) return (this.isPainting = false);
      if (this.isDirty) {
        this.isDirty = false;
        // A slow graphics card gets fewer pixels, so that the movement stays smooth.
        this.pace += (ms - this.pace) * 0.12;
        if (this.pace > 27 && this.quick > 0.5) [this.quick, this.pace] = [this.quick * 0.82, 18];
        this.push.target = this.wanted;
        if (prefersCalm()) this.push.jump(this.push.target);
        else if (this.push.step(ms, 0.1)) [this.isDirty, this.changedAt] = [true, performance.now()];
        this.settle();
        this.paint(this.quick);
        this.placeTags();
        this.lens.refresh();
        return true;
      }
      if (performance.now() - this.changedAt < 140) return true;
      this.paint(this.best);
      return (this.isPainting = false);
    });
  }

  private paint(density: number) {
    const { picture } = this.parts;
    if (!this.wood || !this.ink) return;
    const view = this.view(density);
    if (picture.width !== view.width || picture.height !== view.height) {
      picture.width = view.width;
      picture.height = view.height;
    }
    drawSlice(this.ink, view, this.wood);
  }

  /** A string is stretched from the pith to the bark, with a label where each year begins. */
  placeTags() {
    const { wood, room, turn, grown } = this;
    const { string, tags } = this.parts;
    if (!wood) return;
    const isTree = this.size === 1;
    const [cos, sin] = [Math.cos(room.string), Math.sin(room.string)];
    const reach = (age: number) => distanceAt(wood, room.string - turn, age) * room.radius;
    string.style.transform = `translate(${room.x}px, ${room.y}px) rotate(${room.string}rad) scaleX(${isTree && grown > SEED * 3 ? reach(Math.min(1, grown)) + room.radius * 0.1 : 0})`;
    // Labels lie flat, so they need less room on a steep string than on a level one.
    const gap = Math.min(50 / Math.max(0.01, Math.abs(cos)), 27 / Math.max(0.01, Math.abs(sin)));
    let last = 0;
    for (const tag of tags.children as HTMLCollectionOf<HTMLElement>) {
      const age = Number(tag.dataset.age);
      const at = reach(age);
      const isShown = isTree && age <= grown && at - last > gap;
      if (isShown) last = at;
      tag.toggleAttribute("data-on", isShown);
      tag.style.transform = `translate(${room.x + cos * at}px, ${room.y + sin * at}px)`;
    }
  }
}
