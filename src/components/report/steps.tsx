"use client";

import { Treeline } from "@/components/site/treeline";
import { handOver } from "@/lib/export/save";
import type { Facts } from "@/lib/facts";
import { editLink, type Step } from "@/lib/report/steps";
import { count, workTime } from "@/lib/words";
import { Coded } from "./coded";
import { CopyButton } from "./copy-button";

const gainText = (gain: number) => (gain < 1 ? "under 1 point" : `+${count(Math.round(gain), "point")}`);

function StepFile({ file, repo }: { file: NonNullable<Step["file"]>; repo: Facts["repo"] }) {
  const { path, content, isNew } = file;
  const link = editLink(repo, file);
  return (
    <div className="step-file">
      <p>
        {isNew ? "New file" : "Parts for"} <code>{path}</code>
      </p>
      <pre tabIndex={0} aria-label={`Text of ${path}`}>
        <code>{content}</code>
      </pre>
      <div className="step-actions">
        <CopyButton text={content} label="Copy the text" />
        <button type="button" className="text-button" onClick={() => handOver(new Blob([content], { type: "text/plain" }), path.split("/").pop() ?? "file.txt")}>
          Download it
        </button>
        {link && (
          <a className="text-button" href={link} target="_blank" rel="noreferrer">
            Open it in GitHub’s editor
          </a>
        )}
      </div>
    </div>
  );
}

/** The changes that help the most, in the order of a trail: walk as far as you like today. */
export function Steps({ steps, repo }: { steps: Step[]; repo: Facts["repo"] }) {
  return (
    <section className="steps on-a" id="next" aria-labelledby="next-title">
      <Treeline seed="next" />
      <h2 id="next-title">{steps.length ? "What to do next" : "Nothing left to do"}</h2>
      <p className="steps-lead">
        {steps.length
          ? "The changes that help the most for the least work come first. Minutes are for somebody who does it for the first time, and points show how much the total could rise. Both are estimates."
          : repo.isArchived
            ? "This project is archived, so nobody can change it any more. If you want to go on with it, make a fork and read that one."
            : "Every question I can check has its points. Come back after the next big change."}
      </p>
      {steps.length > 0 && (
        <ol className="trail">
          {steps.map((step, index) => (
            <li key={step.id}>
              <span className="blaze" aria-hidden="true">
                {index + 1}
              </span>
              <details open={index === 0}>
                <summary>
                  <h3>{step.title}</h3>
                  <span className="step-cost">
                    <span>{gainText(step.gain)}</span> <span>{workTime(step.minutes)}</span>
                  </span>
                </summary>
                <div className="step-body">
                  <p>{step.why}</p>
                  <ul>
                    {step.todo.map((item) => (
                      <li key={item}>
                        <Coded text={item} />
                      </li>
                    ))}
                  </ul>
                  {step.file && <StepFile file={step.file} repo={repo} />}
                </div>
              </details>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
