import { releaseSize, type Rings } from "../rings/build";
import { versionOf } from "../github/reduce";
import { seeded, type Random } from "../random";

/**
 * Lets the tree grow. Every new layer of wood lies on the one before, so a bump that appears early is still visible
 * many rings later and fades slowly. That is what makes real rings look like rings and not like circles.
 *
 * The result is a table in polar form: for an angle and a distance from the pith it says how old the wood is there.
 * `age` runs from 0 in the middle to 1 under the bark. The painter on the graphics card and the code that finds
 * the ring under the pointer read the same table.
 */

export const ANGLES = 768;
export const STEPS = 512;
/** The table reaches a little further than the bark, because the bark and the ground around it need it too. */
export const REACH = 1.6;
const LAYERS = 420;
const TURN = Math.PI * 2;

export interface Knot {
  ring: number;
  age: number;
  angle: number;
  /** Distance from the pith to the middle of the knot, and half its length. The slice has a radius of about 1. */
  distance: number;
  size: number;
  label: string;
}

export interface Wood {
  name: string;
  rings: Rings;
  /** Age at which each ring starts, plus a last entry of 1. */
  edges: Float32Array;
  /** ANGLES rows of STEPS ages. */
  table: Float32Array;
  /** Distance from the pith to the bark for each angle. */
  outline: Float32Array;
  knots: Knot[];
  scars: { ring: number; angle: number; width: number }[];
  /** One ray per person. `strength` has one value from 0 to 1 per ring. */
  rays: { name: string; angle: number; strength: Float32Array }[];
  cracks: { angle: number; from: number; width: number; bend: number }[];
}

/** Where the rings begin and end. The width grows with the square root of the commits, so one giant month does not hide the others. */
function ringEdges(rings: Rings): Float32Array {
  const widths = rings.list.map(({ commits }) => 0.55 + Math.sqrt(commits));
  // The pith is a small ring of its own.
  const total = widths.reduce((sum, width) => sum + width, 0);
  const pith = Math.min(0.1, 0.3 / Math.max(3, widths.length));
  const edges = new Float32Array(widths.length + 1);
  let age = pith;
  widths.forEach((width, index) => {
    edges[index] = index === 0 ? 0 : age;
    age += (width / total) * (1 - pith);
  });
  edges[widths.length] = 1;
  return edges;
}

const gap = (a: number, b: number) => {
  const distance = Math.abs(a - b) % TURN;
  return Math.min(distance, TURN - distance);
};

/** Finds a free place, so that knots do not grow into each other. */
function freeAngle(random: Random, taken: number[], tries: number): number {
  let best = 0;
  let room = -1;
  for (let i = 0; i < tries; i++) {
    const angle = random() * TURN;
    const nearest = Math.min(TURN, ...taken.map((other) => gap(angle, other)));
    if (nearest > room) [best, room] = [angle, nearest];
  }
  return best;
}

function pickKnots(rings: Rings, edges: Float32Array, random: Random): Knot[] {
  const releases = rings.list.flatMap((ring, index) =>
    ring.releases.map((release) => {
      const part = (Date.parse(release.date) / 1000 - ring.start) / (ring.end - ring.start);
      return { ring: index, age: edges[index] + (edges[index + 1] - edges[index]) * Math.min(1, Math.max(0, part)), label: versionOf(release.tag), size: releaseSize(release) };
    }),
  );
  const big = releases.filter(({ size }) => size === "major");
  const small = releases.filter(({ size }) => size === "minor");
  // Too many knots would hide the rings. All main versions stay, the others are thinned out evenly.
  const room = Math.max(0, 22 - big.length);
  const kept = small.filter((_, index) => small.length <= room || Math.floor((index * room) / small.length) !== Math.floor(((index - 1) * room) / small.length));
  const patches = big.length + small.length ? [] : releases.slice(-10);
  const knots: Knot[] = [];
  for (const { ring, age, label, size } of [...big.slice(-24), ...kept, ...patches]) {
    if (age < 0.06) continue;
    const near = knots.filter((knot) => Math.abs(knot.age - age) < 0.12).map(({ angle }) => angle);
    knots.push({ ring, age, label, angle: freeAngle(random, near, 14), distance: 0, size: size === "major" ? 0.034 : 0.017 });
  }
  return knots;
}

export function grow(name: string, rings: Rings): Wood {
  const random = seeded(name.toLowerCase());
  const edges = ringEdges(rings);
  const knots = pickKnots(rings, edges, random);
  const scars = rings.list.flatMap(({ scar }, ring) => (scar && edges[ring] > 0.05 ? [{ ring, angle: freeAngle(random, knots.filter((knot) => Math.abs(knot.age - edges[ring]) < 0.2).map(({ angle }) => angle), 14), width: 0.16 + 0.26 * scar }] : []));

  // Slow waves decide where the tree grows faster. They drift while it gets older.
  const waves = Array.from({ length: 15 }, (_, index) => {
    const order = index + 1;
    const height = order === 1 ? 0.13 + random() * 0.06 : (0.16 / order ** 1.25) * (0.45 + random());
    // Sine and cosine are looked up later, because the loops below run a few million times.
    const cosine = Float32Array.from({ length: ANGLES }, (_, i) => Math.cos((order * i * TURN) / ANGLES));
    const sine = Float32Array.from({ length: ANGLES }, (_, i) => Math.sin((order * i * TURN) / ANGLES));
    return { height, phase: random() * TURN, drift: (random() - 0.5) * (order < 3 ? 0.6 : 3.4), swell: random() * TURN, cosine, sine };
  });

  const distance = new Float32Array(ANGLES);
  const layers = new Float32Array(ANGLES * (LAYERS + 1));
  const speed = new Float32Array(ANGLES);
  const step = 1 / LAYERS;
  for (let layer = 1; layer <= LAYERS; layer++) {
    const age = (layer - 0.5) * step;
    speed.fill(1);
    for (const { height, phase, drift, swell, cosine, sine } of waves) {
      const strength = height * Math.min(1, age * 2.4 + 0.3) * (0.72 + 0.28 * Math.sin(swell + age * 5));
      const [forCosine, forSine] = [strength * Math.cos(phase + drift * age), -strength * Math.sin(phase + drift * age)];
      for (let i = 0; i < ANGLES; i++) speed[i] += forCosine * cosine[i] + forSine * sine[i];
    }
    for (let i = 0; i < ANGLES; i++) speed[i] = Math.max(0.3, speed[i]);
    // Wood bulges around a knot from the moment the branch appears.
    for (const knot of knots) {
      const late = age - knot.age;
      if (late < -0.004 || late > knot.size * 1.7) continue;
      const reach = (knot.size * 1.25) / Math.max(0.12, knot.age);
      for (let i = 0; i < ANGLES; i++) {
        const away = gap((i / ANGLES) * TURN, knot.angle) / reach;
        if (away < 3) speed[i] += 1.25 * Math.exp(-away * away);
      }
    }
    // Nothing grows on a scar. The sides grow faster until they meet.
    for (const { ring, angle, width } of scars) {
      const late = (age - edges[ring + 1]) / 0.13;
      if (late < 0 || late > 1) continue;
      for (let i = 0; i < ANGLES; i++) {
        const away = gap((i / ANGLES) * TURN, angle) / (width * (1 - late * 0.75));
        if (away < 1) speed[i] *= 0.12 + 0.88 * away ** 3;
        else if (away < 1.8) speed[i] *= 1 + 0.5 * (1.8 - away) * (away - 1) * 4 * 0.6;
      }
    }
    for (let i = 0; i < ANGLES; i++) distance[i] += speed[i] * step;
    // Young bark is under tension, which slowly pulls bumps flat.
    let before = distance[ANGLES - 1];
    const first = distance[0];
    for (let i = 0; i < ANGLES; i++) {
      const here = distance[i];
      const after = i === ANGLES - 1 ? first : distance[i + 1];
      distance[i] = here + 0.16 * (before - 2 * here + after);
      before = here;
    }
    for (let i = 0; i < ANGLES; i++) layers[i * (LAYERS + 1) + layer] = distance[i];
  }

  // Make the average radius 1, whatever the waves did.
  const average = distance.reduce((sum, value) => sum + value, 0) / ANGLES;
  for (let i = 0; i < layers.length; i++) layers[i] /= average;

  const table = new Float32Array(ANGLES * STEPS);
  const outline = new Float32Array(ANGLES);
  for (let i = 0; i < ANGLES; i++) {
    const row = i * (LAYERS + 1);
    const edge = layers[row + LAYERS];
    outline[i] = edge;
    let layer = 0;
    for (let k = 0; k < STEPS; k++) {
      const wanted = (k / (STEPS - 1)) * REACH;
      if (wanted >= edge) {
        // Outside the wood the numbers simply go on, so the bark can use them as a distance.
        table[i * STEPS + k] = 1 + (wanted - edge);
        continue;
      }
      while (layer < LAYERS - 1 && layers[row + layer + 1] <= wanted) layer++;
      const [low, high] = [layers[row + layer], layers[row + layer + 1]];
      table[i * STEPS + k] = (layer + (wanted - low) / Math.max(1e-6, high - low)) * step;
    }
  }

  const radiusAt = (angle: number, age: number) => {
    const row = (Math.round((angle / TURN) * ANGLES) % ANGLES) * (LAYERS + 1);
    const layer = Math.min(LAYERS - 1, Math.floor(age * LAYERS));
    return layers[row + layer] + (layers[row + layer + 1] - layers[row + layer]) * (age * LAYERS - layer);
  };
  for (const knot of knots) knot.distance = radiusAt(knot.angle, knot.age) + knot.size * 0.8;

  const people = rings.people.slice(0, 90);
  const busiest = Math.max(1, ...rings.list.map(({ commits }) => commits));
  const offset = random() * TURN;
  const rays = people.map(({ name: person, rings: work }, index) => {
    const strength = new Float32Array(rings.list.length);
    const places = [...work.keys()];
    const [from, to] = [Math.min(...places), Math.max(...places)];
    for (let ring = from; ring <= to; ring++) strength[ring] = 0.16;
    for (const [ring, commits] of work) strength[ring] = 0.3 + 0.7 * Math.sqrt(commits / busiest);
    // The golden angle spreads any number of rays evenly, and the most active people end up far apart.
    return { name: person, angle: (offset + index * 2.399963) % TURN, strength };
  });

  const dryCracks = rings.dryness > 0.02 ? Math.round(3 + rings.dryness * 6) : 0;
  const cracks = Array.from({ length: dryCracks }, (_, index) => ({
    angle: (offset + ((index + (random() - 0.5) * 0.6) / dryCracks) * TURN) % TURN,
    from: index === 0 ? 0.02 : 0.25 + random() * 0.5,
    width: (index === 0 ? 0.05 : 0.012 + random() * 0.022) * (0.4 + 0.6 * rings.dryness),
    bend: (random() - 0.5) * 0.3,
  }));

  return { name, rings, edges, table, outline, knots, scars, rays, cracks };
}

/** Age of the wood at a place. The angle is that of the wood itself, without the turn of the slice. */
export function ageAt({ table }: Pick<Wood, "table">, angle: number, distance: number): number {
  const x = ((((angle / TURN) % 1) + 1) % 1) * ANGLES;
  const y = Math.min(STEPS - 1.001, (distance / REACH) * (STEPS - 1));
  const [column, row] = [Math.floor(x) % ANGLES, Math.floor(y)];
  const [fx, fy] = [x - Math.floor(x), y - row];
  const at = (i: number, k: number) => table[(i % ANGLES) * STEPS + k];
  const inner = at(column, row) * (1 - fx) + at(column + 1, row) * fx;
  const outer = at(column, row + 1) * (1 - fx) + at(column + 1, row + 1) * fx;
  return inner * (1 - fy) + outer * fy;
}

/** The other way round: how far from the pith the wood of this age lies. */
export function distanceAt(wood: Pick<Wood, "table">, angle: number, age: number): number {
  let [low, high] = [0, REACH];
  for (let i = 0; i < 18; i++) {
    const middle = (low + high) / 2;
    if (ageAt(wood, angle, middle) < age) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}

/** Number of the ring that wood of this age belongs to. */
export function ringAt({ edges }: Pick<Wood, "edges">, age: number): number {
  let [low, high] = [0, edges.length - 2];
  while (low < high) {
    const middle = (low + high + 1) >> 1;
    if (edges[middle] <= age) low = middle;
    else high = middle - 1;
  }
  return Math.max(0, low);
}
