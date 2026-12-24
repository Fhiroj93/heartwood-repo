import type { Wood } from "./grow";
import { Painter, type View } from "./painter";
import { drawPlain } from "./plain";

/** Browsers only allow a few graphics contexts, so every picture on the page is drawn by the same painter. */
let painter: Painter | null | undefined;
let warming: Promise<void> | null = null;

/** Prepares the painter while other things load. After that every picture can be drawn without a pause. */
export function warmUp(): Promise<void> {
  // Without WebGL 2, or when the graphics card is not allowed to help, the plain drawing works everywhere.
  warming ??= Painter.make().then((made) => void (painter = made), () => void (painter = null));
  return warming;
}

function getPainter(): Painter | null {
  // The graphics card can be taken away, for example when a laptop wakes up. Then a new painter is needed at once.
  if (painter === undefined || painter?.isLost) {
    try {
      painter = Painter.makeNow();
    } catch {
      painter = null;
    }
  }
  return painter;
}

export function drawSlice(target: CanvasRenderingContext2D, view: View, wood: Wood) {
  const found = getPainter();
  if (!found) return drawPlain(target, view, wood);
  found.setWood(wood);
  found.paintInto(target, view);
}

/** Where the light stands. By day it is high, at night one lamp shines from the right and shadows are long. */
export const DAY = { night: 0, light: -0.9, shadow: 0.16 };
export const NIGHT = { night: 1, light: -0.35, shadow: 0.62 };
