import type { CSSProperties } from "react";
import { Treeline } from "@/components/site/treeline";
import { JUDGED_AS, type Report } from "@/lib/report";
import { list } from "@/lib/words";

/** The four layers side by side, each as wide as it counts and filled as high as its score. The filled wood is the total. */
export function ScoreBand({ report }: { report: Report }) {
  const { layers, score, profile, facts } = report;
  if (score === null) return null;
  const judged = layers.filter((layer) => layer.score !== null);
  const left = layers.filter((layer) => layer.score === null).map(({ name }) => name.toLowerCase());
  return (
    <section className="scores on-b" id="scores" aria-labelledby="scores-title">
      <Treeline seed="scores" />
      <h2 id="scores-title">Four layers, one score</h2>
      <ol>
        {layers.map(({ id, name, weight, score: own }) => (
          <li key={id} data-layer={id} data-low={(own ?? 0) < 24 || undefined} style={{ "--weight": weight, "--score": own ?? 0 } as CSSProperties}>
            <a href={`#${id}`}>
              <span className="scores-wood">
                <strong>{own ?? "–"}</strong>
              </span>
              <span className="scores-name">
                {name} <small>{own === null ? "not judged" : `counts ${weight}%`}</small>
              </span>
            </a>
          </li>
        ))}
      </ol>
      <div className="scores-text">
        <p>
          The larger a piece, the more the layer counts, and the filled part is its score. So all the filled wood together is the total: {judged.map((layer) => `${layer.score} × ${layer.weight}%`).join(" + ")}
          {left.length ? `, divided by ${judged.reduce((sum, { weight }) => sum + weight, 0)}% because the ${list(left)} is not judged` : ""} = <strong>{score}</strong>. Inside a layer, every question gives points, and the score is the share of points it got.
        </p>
        <p>
          {facts.repo.name} is judged as {JUDGED_AS[profile.size]} A score is an estimate made by fixed rules. It shows where to look, and it does not say how good the people are.
        </p>
        {facts.gaps.length > 0 && (
          <div className="gaps">
            <h3>What I could not read</h3>
            <ul>
              {facts.gaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </section>
  );
}
