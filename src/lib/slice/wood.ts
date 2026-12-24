import type { Growth } from "../github/collect";
import { buildRings, type Rings } from "../rings/build";
import { grow, type Wood } from "./grow";
import { warmUp } from "./shared";
import type { Order } from "./worker";

/** Grows the wood away from the page, so that scrolling and typing stay smooth. */

export const growthKey = ({ repo, takenAt }: Growth) => `${repo.owner}/${repo.name}@${takenAt}`;

interface Waiting extends Order {
  done: (wood: Wood) => void;
}

const ready = new Map<string, Promise<Wood>>();
const waiting = new Map<number, Waiting>();
let worker: Worker | null = null;
let last = 0;

function startWorker(): Worker {
  const made = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
  made.onmessage = ({ data }: MessageEvent<{ id: number; wood: Wood }>) => {
    waiting.get(data.id)?.done(data.wood);
    waiting.delete(data.id);
  };
  made.onerror = () => {
    // The worker could not start. Everything that waits is done here instead.
    worker = null;
    for (const { id, name, rings, done } of [...waiting.values()]) {
      waiting.delete(id);
      done(grow(name, rings));
    }
  };
  return made;
}

function growAway(name: string, rings: Rings): Promise<Wood> {
  return new Promise((done) => {
    const id = ++last;
    try {
      worker ??= startWorker();
      waiting.set(id, { id, name, rings, done });
      worker.postMessage({ id, name, rings } satisfies Order);
    } catch {
      waiting.delete(id);
      done(grow(name, rings));
    }
  });
}

function once(key: string, job: () => Promise<Wood>): Promise<Wood> {
  const known = ready.get(key);
  if (known) return known;
  // A tree is ready when its shape is known and the painter can draw it.
  const wood = Promise.all([job(), warmUp()]).then(([made]) => made);
  ready.set(key, wood);
  // One wood is a few megabytes, so only the newest ones stay.
  if (ready.size > 4) ready.delete([...ready.keys()][0]);
  return wood;
}

export const woodFor = (growth: Growth): Promise<Wood> => once(growthKey(growth), () => growAway(`${growth.repo.owner}/${growth.repo.name}`, buildRings(growth)));

/** A young tree for the time of waiting, with one ring for each step of the work. */
export function sapling(steps: number): Promise<Wood> {
  const list = Array.from({ length: steps }, (_, index) => ({ start: index, end: index + 1, commits: 8 + (index % 3) * 4, people: [], added: 0, removed: 0, releases: [], scar: 0 }));
  return once("sapling", () => growAway("a young tree", { unit: "month", list, commits: 0, people: [], life: 1, dryness: 0, lastWork: 0 }));
}
