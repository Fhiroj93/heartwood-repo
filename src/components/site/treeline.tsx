import { seeded } from "@/lib/random";

const WIDE = 1440;
const HIGH = 132;

/** A row of spruces. Every tree is a few branches cut with a knife, so no two are the same. */
function trees(seed: string): string {
  const random = seeded(seed);
  const at = (x: number, y: number) => `${x.toFixed(1)} ${y.toFixed(1)}`;
  let path = "";
  for (let x = -12; x < WIDE + 12; x += 13 + random() * 25) {
    const high = 30 + random() ** 1.7 * 92;
    const wide = 7 + high * 0.17;
    const tiers = 3 + Math.round(high / 17);
    const sides = [-1, 1].map((side) => {
      const points: string[] = [];
      for (let i = 0; i < tiers; i++) {
        const y = HIGH - (high * i) / tiers;
        const out = wide * (1 - i / tiers) ** 0.9 * (0.82 + random() * 0.36);
        points.push(at(x + side * out, y + random() * 3), at(x + side * out * 0.4, y - (high / tiers) * 0.42));
      }
      return points;
    });
    path += `M${[...sides[0], at(x + (random() - 0.5) * 2, HIGH - high), ...sides[1].reverse()].join("L")}Z`;
  }
  return path;
}

/** Stands on the upper edge of a section, in the colour of that section. The trees get longer while the page moves, like shadows in the evening. */
export function Treeline({ seed }: { seed: string }) {
  return (
    <svg className="treeline" viewBox={`0 0 ${WIDE} ${HIGH}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true">
      <path d={trees(seed)} />
    </svg>
  );
}
