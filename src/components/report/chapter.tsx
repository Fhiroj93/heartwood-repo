import type { CSSProperties, ReactNode } from "react";
import { Microscope } from "@/components/slice/microscope";
import { Treeline } from "@/components/site/treeline";
import type { Layer, LayerId, Report } from "@/lib/report";
import type { Check } from "@/lib/report/checks";
import type { PlateSpot } from "@/lib/slice/plate";

/** Where each chapter looks into the wood, and how deep. */
const SPOTS: Record<LayerId, PlateSpot> = {
  bark: { age: 1.01, angle: 0.55, from: 1.5, to: 4.2 },
  living: { age: 0.985, angle: 2.5, from: 2.6, to: 11 },
  sapwood: { age: 0.7, angle: 4.1, from: 2, to: 6.5 },
  heartwood: { age: 0.02, angle: 5.4, from: 1.6, to: 4.4 },
};

const show = (points: number) => String(Math.round(points * 10) / 10);

/** Every question with its answer. The line below fills up as far as points were earned. */
export function Checks({ checks }: { checks: Pick<Check, "id" | "title" | "points" | "of" | "found">[] }) {
  return (
    <ul className="checks">
      {checks.map(({ id, title, points, of, found }) => (
        <li key={id} style={{ "--part": points / of } as CSSProperties}>
          <strong>{title}</strong>
          <span className="points">
            <strong>{show(points)}</strong> of {of}
          </span>
          <p>{found}</p>
        </li>
      ))}
    </ul>
  );
}

interface Props {
  layer: Layer;
  report: Report;
  ground: "a" | "b";
  side: "left" | "right";
  children?: ReactNode;
}

export function Chapter({ layer, report, ground, side, children }: Props) {
  const { id, name, about, score, verdict, checks } = layer;
  const { facts, rings } = report;
  return (
    <section className={`chapter on-${ground}`} id={id} data-side={side} aria-labelledby={`${id}-title`}>
      <Treeline seed={id} />
      <h2 id={`${id}-title`}>{name}</h2>
      <div className="chapter-body">
        {rings.list.length > 0 && (
          <figure className="chapter-plate">
            <Microscope facts={facts} spot={SPOTS[id]} label={`The wood of ${facts.repo.name} through a microscope: ${name.toLowerCase()}`} />
            <figcaption>{about}</figcaption>
          </figure>
        )}
        <div className="chapter-text">
          <p className="chapter-score">
            {score !== null && <strong>{score}</strong>}
            <span>
              {score !== null && "of 100. "}
              {verdict}
            </span>
          </p>
          {checks.length > 0 && <Checks checks={checks} />}
          {children}
        </div>
      </div>
    </section>
  );
}
