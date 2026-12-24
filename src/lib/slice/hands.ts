/** Turns pointer and keyboard events into the three things people can do with the slice: read a ring, turn the wood, step through the rings. */

export interface Hands {
  /** Place of the pointer, measured from the pith in CSS pixels. */
  read: (x: number, y: number) => void;
  turn: (radians: number) => void;
  letGo: (radiansPerMs: number) => void;
  step: (rings: number) => void;
  jump: (to: "first" | "last") => void;
}

const KEYS: Record<string, number> = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 };
/** A finger is never quite still, so a tap may move this far. */
const TAP = 8;

export function attachHands(host: HTMLElement, hands: Hands, signal: AbortSignal) {
  let held: { id: number; x: number; y: number; angle: number; isTurning: boolean; at: number; speed: number } | null = null;

  const placeOf = (event: PointerEvent) => {
    const box = host.getBoundingClientRect();
    return { x: event.clientX - box.left - box.width / 2, y: event.clientY - box.top - box.height / 2 };
  };
  const on = <K extends keyof HTMLElementEventMap>(name: K, listener: (event: HTMLElementEventMap[K]) => void) => host.addEventListener(name, listener, { signal });

  on("pointerdown", (event) => {
    if (event.button !== 0) return;
    const { x, y } = placeOf(event);
    held = { id: event.pointerId, x, y, angle: Math.atan2(y, x), isTurning: false, at: event.timeStamp, speed: 0 };
  });

  on("pointermove", (event) => {
    const { x, y } = placeOf(event);
    if (!held || held.id !== event.pointerId) {
      if (event.pointerType !== "touch") hands.read(x, y);
      return;
    }
    if (!held.isTurning) {
      if (Math.hypot(x - held.x, y - held.y) < (event.pointerType === "touch" ? TAP : 4)) return;
      held.isTurning = true;
      held.angle = Math.atan2(y, x);
      held.at = event.timeStamp;
      host.setPointerCapture(event.pointerId);
      host.dataset.turning = "";
      return;
    }
    const angle = Math.atan2(y, x);
    let change = angle - held.angle;
    if (change > Math.PI) change -= Math.PI * 2;
    if (change < -Math.PI) change += Math.PI * 2;
    const ms = Math.max(1, event.timeStamp - held.at);
    // Mixed with the speed before, so that one uneven event at the end does not decide the throw.
    held.speed = held.speed * 0.6 + (change / ms) * 0.4;
    held.angle = angle;
    held.at = event.timeStamp;
    hands.turn(change);
  });

  const release = (event: PointerEvent) => {
    if (!held || held.id !== event.pointerId) return;
    const { isTurning, speed, at } = held;
    held = null;
    delete host.dataset.turning;
    if (isTurning) hands.letGo(event.timeStamp - at < 80 ? speed : 0);
    else if (event.type === "pointerup") {
      const { x, y } = placeOf(event);
      hands.read(x, y);
    }
  };
  on("pointerup", release);
  on("pointercancel", release);

  on("keydown", (event) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key in KEYS) hands.step(KEYS[event.key]);
    else if (event.key === "Home" || event.key === "End") hands.jump(event.key === "Home" ? "first" : "last");
    else return;
    event.preventDefault();
  });
}
