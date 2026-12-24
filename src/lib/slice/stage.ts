import type { Growth } from "../github/collect";
import { glide, onFrame, prefersCalm, run, settle, Spring } from "../motion/ticker";
import { STEPS } from "../github/steps";
import { keyMoments } from "../rings/story";
import { ageAt, distanceAt, ringAt, type Wood } from "./grow";
import { attachHands } from "./hands";
import { Scene, SEED, type SceneParts } from "./scene";
import { DAY, NIGHT, warmUp } from "./shared";
import { growthKey, sapling, woodFor } from "./wood";

const TURN = Math.PI * 2;
const GROWING = 2600;
const SHRINKING = 420;
const RESTING = 3800;
/** Size of the young tree that stands there while people wait. */
const YOUNG = 0.56;

export interface Reading {
  ring: number;
  /** Set when the ring is one of the places that tell the life of the project. */
  why: string | null;
}

interface Events {
  onWood: (wood: Wood) => void;
  onRead: (reading: Reading | null) => void;
}

/** Decides what the slice on the first screen does. React only hears about it when the text on the sign has to change. */
export class Stage {
  private readonly scene: Scene;
  private readonly life = new AbortController();
  private story = new AbortController();
  private tour = new AbortController();
  private readonly young = new Spring(0, 9);
  private stepsDone = 0;
  private stopRising = () => {};

  private key = "";
  private spin = 0;
  private hasSky = false;
  private reading: Reading | null = null;
  private why = new Map<number, string>();

  constructor(
    parts: SceneParts,
    private readonly events: Events,
  ) {
    const { signal } = this.life;
    this.scene = new Scene(parts, signal);
    void warmUp();
    attachHands(
      parts.host,
      {
        read: (x, y) => this.readAt(x, y),
        turn: (radians) => this.turnBy(radians),
        letGo: (speed) => this.letGo(speed),
        step: (rings) => this.readRing((this.reading?.ring ?? this.lastRing) + (this.reading ? rings : 0)),
        jump: (to) => this.readRing(to === "first" ? 0 : this.lastRing),
      },
      signal,
    );
  }

  stop() {
    this.life.abort();
    this.story.abort();
    this.tour.abort();
    this.scene.stop();
  }

  /* --------------------------------------------------- What happens */

  /** While a repository is being read, a young tree stands there and gets one ring for each step that is done. */
  async wait(stepsDone: number) {
    this.stepsDone = stepsDone;
    if (this.key !== "sapling") {
      this.key = "sapling";
      const signal = this.begin();
      const [wood] = await Promise.all([sapling(STEPS.length), this.shrink(signal)]);
      if (signal.aborted) return;
      this.scene.plant(wood, YOUNG, 0);
      this.young.jump(0);
    } else if (this.scene.size === 1) return; // The old slice is still shrinking. The first call goes on from there.
    const edges = this.scene.wood?.edges ?? [0, 1];
    this.young.target = edges[Math.min(this.stepsDone + 1, edges.length - 1)];
    if (prefersCalm()) this.young.jump(this.young.target);
    const { signal } = this.story;
    this.stopRising();
    this.stopRising = onFrame((ms) => {
      if (signal.aborted) return false;
      const isMoving = this.young.step(ms, 0.001);
      this.scene.grown = this.young.value;
      this.scene.changed();
      return isMoving;
    });
  }

  async show(growth: Growth) {
    const key = growthKey(growth);
    if (this.key === key) return;
    this.key = key;
    const signal = this.begin();
    const isCalm = prefersCalm();
    const [wood] = await Promise.all([woodFor(growth), isCalm ? null : this.shrink(signal)]);
    if (signal.aborted) return;

    this.scene.plant(wood, 1, this.bestTurn(wood));
    this.why = new Map(keyMoments(wood.rings).map(({ ring, why }) => [ring, why]));
    this.events.onWood(wood);
    if (!wood.rings.list.length) return;
    if (!isCalm) {
      const start = this.scene.grown;
      const rings = wood.rings.list.length;
      await run(
        GROWING,
        (t) => {
          // Every ring gets the same time, so the front hurries through busy years and nearly stands still in quiet ones.
          const place = (t * 0.55 + glide(t) * 0.45) * rings;
          const ring = Math.min(rings - 1, Math.floor(place));
          this.scene.grown = Math.max(start * (1 - t), wood.edges[ring] + (wood.edges[ring + 1] - wood.edges[ring]) * (place - ring));
          this.scene.changed();
        },
        signal,
      );
      if (signal.aborted) return;
    }
    this.scene.grown = 1;
    this.scene.changed();
    void this.walk(signal);
  }

  /** Night falls and the light travels the long way round. */
  setNight(isNight: boolean) {
    const target = isNight ? NIGHT : DAY;
    const from = { ...this.scene.sky };
    if (!this.hasSky || prefersCalm() || !this.scene.isVisible) {
      this.hasSky = true;
      this.scene.sky = { ...target };
      return this.scene.changed();
    }
    const way = (isNight ? -1 : 1) * (TURN - Math.abs(NIGHT.light - DAY.light));
    void run(
      1100,
      (t) => {
        const part = glide(t);
        const mix = (a: number, b: number) => a + (b - a) * part;
        this.scene.sky = { night: mix(from.night, target.night), light: t < 1 ? from.light + way * part : target.light, shadow: mix(from.shadow, target.shadow) + 0.35 * Math.sin(Math.PI * part) };
        this.scene.changed();
      },
      this.life.signal,
    );
  }

  /** The labels have been written. Puts them in their place. */
  tagsChanged() {
    this.scene.placeTags();
  }

  private begin(): AbortSignal {
    this.story.abort();
    this.tour.abort();
    this.story = new AbortController();
    this.spin = 0;
    this.scene.lens.close();
    this.setReading(null);
    return this.story.signal;
  }

  private async shrink(signal: AbortSignal) {
    const from = this.scene.grown;
    if (from <= SEED * 2 || prefersCalm()) return;
    await run(SHRINKING, (t) => ((this.scene.grown = from + (SEED - from) * settle(t)), this.scene.changed()), signal);
  }

  /** The lens visits the places that tell the story. It stops as soon as somebody takes over. */
  private async walk(signal: AbortSignal) {
    const moments = [...this.why.keys()];
    if (!moments.length) return;
    const { from, to } = this.scene.room;
    this.tour = new AbortController();
    const stop = AbortSignal.any([signal, this.tour.signal]);
    const rest = (ms: number) =>
      new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, ms);
        stop.addEventListener("abort", () => (clearTimeout(timer), resolve()), { once: true });
      });
    // Without motion there is no walk. The newest ring is the best single place.
    const stops = prefersCalm() ? moments.slice(-1) : moments;
    await rest(prefersCalm() ? 0 : 350);
    for (const [index, ring] of stops.entries()) {
      while (!this.scene.isVisible && !stop.aborted) await rest(500);
      if (stop.aborted) return;
      this.point(ring, from + ((to - from) * (index + 1)) / stops.length);
      await rest(RESTING);
    }
  }

  /* --------------------------------------------------- Reading */

  /** Only a whole tree can be read and turned. */
  private get isReady() {
    return this.scene.size === 1 && this.scene.grown >= 1 && Boolean(this.scene.wood?.rings.list.length);
  }

  private get lastRing() {
    return Math.max(0, (this.scene.wood?.rings.list.length ?? 1) - 1);
  }

  private setReading(ring: number | null) {
    if (ring === (this.reading?.ring ?? null)) return;
    this.reading = ring === null ? null : { ring, why: this.why.get(ring) ?? null };
    this.scene.ring = ring;
    this.events.onRead(this.reading);
    this.scene.changed();
  }

  private readAt(x: number, y: number) {
    const { wood } = this.scene;
    if (!wood || !this.isReady) return;
    const age = ageAt(wood, Math.atan2(y, x) - this.scene.turn, Math.hypot(x, y) / this.scene.room.radius);
    if (age > 1.02) return;
    this.tour.abort();
    this.scene.lens.to(this.scene.room.x + x, this.scene.room.y + y);
    this.setReading(ringAt(wood, age));
  }

  /** From the keyboard: the lens goes straight in or out from where it is. */
  private readRing(ring: number) {
    if (!this.isReady) return;
    this.tour.abort();
    const { x, y } = this.scene.lens.place;
    this.point(Math.min(this.lastRing, Math.max(0, ring)), this.scene.lens.isOpen ? Math.atan2(y - this.scene.room.y, x - this.scene.room.x) : this.scene.room.to);
  }

  private point(ring: number, angle: number) {
    const { wood, room } = this.scene;
    if (!wood) return;
    const distance = distanceAt(wood, angle - this.scene.turn, (wood.edges[ring] + wood.edges[ring + 1]) / 2) * room.radius;
    this.scene.lens.to(room.x + Math.cos(angle) * distance, room.y + Math.sin(angle) * distance);
    this.setReading(ring);
  }

  private turnBy(radians: number) {
    if (!this.isReady) return;
    this.tour.abort();
    this.spin = 0;
    this.scene.turn = (this.scene.turn + radians) % TURN;
    this.turned();
  }

  /** The slice is heavy: it goes on turning for a while and slows down evenly. */
  private letGo(speed: number) {
    if (!this.isReady || prefersCalm()) return;
    this.spin = Math.max(-0.006, Math.min(0.006, speed));
    onFrame((ms) => {
      if (Math.abs(this.spin) < 0.00002 || this.story.signal.aborted) return false;
      this.scene.turn = (this.scene.turn + this.spin * ms) % TURN;
      this.spin *= Math.exp(-ms / 850);
      this.turned();
    });
  }

  private turned() {
    const { x, y } = this.scene.lens.place;
    if (this.scene.wood && this.scene.lens.isOpen) {
      const [dx, dy] = [x - this.scene.room.x, y - this.scene.room.y];
      this.setReading(ringAt(this.scene.wood, Math.min(0.9999, ageAt(this.scene.wood, Math.atan2(dy, dx) - this.scene.turn, Math.hypot(dx, dy) / this.scene.room.radius))));
    }
    this.scene.changed();
  }

  /** Turns the short side of the slice towards the text, so that there is more of it to see. */
  private bestTurn(wood: Wood): number {
    const turns = Array.from({ length: 72 }, (_, step) => (step / 72) * TURN);
    const reaches = turns.map((turn) => this.scene.reach(wood, turn));
    return turns[reaches.indexOf(Math.min(...reaches))];
  }
}
