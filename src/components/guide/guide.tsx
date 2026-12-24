"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import { useAiConnect } from "@/lib/ai/session";
import { guideFiles } from "@/lib/guide/files";
import type { Report } from "@/lib/report";
import { AiConnect } from "./ai-connect";
import { useGuide } from "./use-guide";

const GuideText = dynamic(() => import("./guide-text").then((module) => module.GuideText));

/** The one thing the visitor's own AI does here: explain the repository to a newcomer. Everything else works without it. */
export function Guide({ report }: { report: Report }) {
  const connect = useAiConnect();
  const [isOpen, setOpen] = useState(false);
  const { session, models } = connect;
  const { guide, provider, isBusy, hasFailed, status, start, stop } = useGuide(report, session);
  const { readme, files, names } = useMemo(() => guideFiles(report), [report]);
  const { name } = report.facts.repo;
  const options = !session || models.some((model) => model.id === session.model) ? models : [{ id: session.model, label: session.model }, ...models];

  return (
    <div className="guide" id="guide">
      <div className="guide-board">
        <h2>New here? Take a guide.</h2>
        <p>Your own AI model can walk you through {name}: what it is for, how it works inside, and which files to read first.</p>
        {!session && !isOpen && (
          <>
            <button type="button" className="button" onClick={() => setOpen(true)}>
              Connect my AI key
            </button>
            <p>The rest of this page needs no AI.</p>
          </>
        )}
        {!session && isOpen && <AiConnect connect={connect} onClose={() => setOpen(false)} />}
        {session && (
          <>
            <p className="guide-session">
              <span>Connected to {provider}</span>
              {options.length > 1 ? (
                <select aria-label="Model" value={session.model} onChange={(event) => connect.chooseModel(event.target.value)} disabled={isBusy}>
                  {options.map((model) => (
                    <option key={model.id} value={model.id}>
                      {model.label}
                    </option>
                  ))}
                </select>
              ) : (
                <span>{session.model}</span>
              )}
            </p>
            <div className="step-actions">
              {isBusy ? (
                <button type="button" className="button" onClick={stop}>
                  Stop
                </button>
              ) : (
                <button type="button" className="button" onClick={start} autoFocus={isOpen}>
                  {guide ? "Explain it again" : `Explain ${name} to me`}
                </button>
              )}
              <button
                type="button"
                className="text-button"
                onClick={() => {
                  stop();
                  setOpen(false);
                  connect.disconnect();
                }}
              >
                Forget key
              </button>
            </div>
          </>
        )}
        <p className="guide-status" role={hasFailed ? "alert" : "status"} data-busy={isBusy || undefined}>
          {status}
        </p>
        <details>
          <summary>What is sent{provider && ` to ${provider}`}</summary>
          <p>Only public things about this repository: the sentences from the top of this page, the list of next steps, {names.length} file names, and the beginning of these files.</p>
          <ul>
            {[readme, ...files].filter(Boolean).map((path) => (
              <li key={path}>
                <code>{path}</code>
              </li>
            ))}
          </ul>
        </details>
      </div>
      {guide && <GuideText guide={guide.text} by={guide.by} repo={report.facts.repo} />}
    </div>
  );
}
