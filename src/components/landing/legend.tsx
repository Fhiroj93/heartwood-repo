import { Treeline } from "@/components/site/treeline";
import { CoreFigure } from "./core-figure";

const PARTS: [name: string, text: string][] = [
  ["Bark", "What a visitor sees first. The README gets points for each part, and links that lead nowhere are listed."],
  ["Living layer", "What happens now: commits, releases, answers to issues, and how many people carry the work."],
  ["Sapwood", "The code: what it is built with, what each folder is for, where to start reading, tests and order."],
  ["Heartwood", "What it stands on: old packages, known security problems, and files that should not be public."],
];

/** The one section below the tool: how to read a slice, and what is in a report. */
export function Legend() {
  return (
    <>
      <section className="legend on-b" id="rings" aria-labelledby="rings-title">
        <Treeline seed="legend" />
        <div className="legend-head">
          <h2 id="rings-title">A tree writes down every year.</h2>
          <p>A good year leaves a wide ring, a hard one a thin ring. A repository keeps its history in the same way, only nobody reads thousands of commits. So here they are as wood.</p>
        </div>
        <CoreFigure />
        <p className="legend-note">All of this is counted, nothing is guessed: commits, releases, people and removed lines come from GitHub. Pale lines from the middle outwards are people, one line each. Only the outline of the slice is made up, and it is always the same for the same repository.</p>
      </section>
      <section className="layers on-a" aria-labelledby="layers-title">
        <Treeline seed="layers" />
        <h2 id="layers-title">Then the report goes through the tree, from the outside in.</h2>
        <dl>
          {PARTS.map(([name, text]) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <p className="layers-end">At the end you get the ten changes that help the most, many of them with a finished file to copy. No account and no AI key needed.</p>
      </section>
    </>
  );
}
