"use client";

import type { Address } from "@/lib/github/address";
import { STEPS, type StepId } from "@/lib/github/steps";
import type { Reading } from "@/lib/reader/store";
import { Meter } from "./meter";
import { RepoName } from "./repo-name";

/** What happens right now, one line for each real step. */
export function Progress({ address, steps, onStop }: { address: Address; steps: Reading["steps"]; onStop: () => void }) {
  // The reader itself has to load first. For the visitor that is already the first step.
  const stateOf = (id: StepId) => steps[id]?.state ?? (id === STEPS[0].id ? "working" : "waiting");
  const notes = Object.values(steps).flatMap((step) => (step?.state === "working" && step.note ? [step.note] : []));
  return (
    <>
      <RepoName {...address} />
      <ol className="steps-now">
        {STEPS.map(({ id, label }) => (
          <li key={id} data-state={stateOf(id)}>
            {label}
            <span className="sr-only">{{ done: ", done", partly: ", not complete", working: ", working on it", waiting: "" }[stateOf(id)]}</span>
          </li>
        ))}
      </ol>
      <p className="lead" role="status">
        {notes[0] ?? "Your browser is asking GitHub. This takes a few seconds."}
      </p>
      <button type="button" className="button" onClick={onStop}>
        Stop
      </button>
      <Meter />
    </>
  );
}
