"use client";

import Link from "next/link";
import type { Address } from "@/lib/github/address";
import { sameAddress } from "@/lib/reader/store";
import type { Report } from "@/lib/report";
import { scoreWord, showDate } from "@/lib/words";
import { RepoName } from "./repo-name";

interface Props {
  report: Report;
  /** The address in the browser. GitHub may have moved the repository since. */
  asked: Address;
  /** The report comes from a file on this site and not from GitHub. */
  isSaved: boolean;
  onLive: () => void;
}

/** The answer in ten seconds: the name, the score and a few plain sentences. */
export function Summary({ report, asked, isSaved, onLive }: Props) {
  const { facts, score, overview } = report;
  return (
    <>
      <RepoName owner={facts.repo.owner} name={facts.repo.name} />
      {score === null ? null : (
        <p className="score-line">
          <strong>{score}</strong>
          <span>
            of 100. {scoreWord(score)}.<a href="#scores">How it is counted</a>
          </span>
        </p>
      )}
      <div className="overview">
        {!sameAddress(asked, facts.repo) && (
          <p>
            You asked for {asked.owner}/{asked.name}. It has moved, and this is its new address.
          </p>
        )}
        {overview.map((sentence) => (
          <p key={sentence}>{sentence}</p>
        ))}
      </div>
      <p className="jump">
        {report.steps.length > 0 && (
          <a className="button" href="#next">
            See what to fix first
          </a>
        )}
        <a className="text-button" href="#guide">
          Explain it to me
        </a>
      </p>
      <p className="read-when">
        {isSaved ? `Saved on ${showDate(facts.takenAt)}.` : `Read on ${showDate(facts.takenAt)}, straight from GitHub.`}{" "}
        <button type="button" className="text-button" onClick={onLive}>
          {isSaved ? "Read it live" : "Read it again"}
        </button>{" "}
        <Link href="/" className="text-button">
          Read another one
        </Link>
      </p>
    </>
  );
}
