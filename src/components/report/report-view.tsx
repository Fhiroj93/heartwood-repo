"use client";

import { Guide } from "@/components/guide/guide";
import { AddressBoard } from "@/components/reader/address-board";
import type { Report } from "@/lib/report";
import { Branches } from "./branches";
import { Chapter, Checks } from "./chapter";
import { Findings } from "./findings";
import { Packages } from "./packages";
import { RingList } from "./ring-list";
import { ScoreBand } from "./score-band";
import { Stack } from "./stack";
import { Steps } from "./steps";
import { Take } from "./take";

/** Everything below the first screen, from the bark to the core. The grounds take turns. */
export function ReportView({ report }: { report: Report }) {
  const { facts, layers, readme, rings, languages, stack, structure, packages, risks, steps } = report;
  const [bark, living, sapwood, heartwood] = layers;
  return (
    <>
      <ScoreBand report={report} />
      <Chapter layer={bark} report={report} ground="a" side="left">
        {readme.path && (
          <div className="part">
            <h3>The README, part by part</h3>
            <Checks checks={readme.parts} />
          </div>
        )}
        {readme.broken.length > 0 && (
          <div className="part">
            <h3>Links that lead nowhere</h3>
            <ul className="paths">
              {readme.broken.map((path) => (
                <li key={path}>
                  <code>{path}</code>
                </li>
              ))}
            </ul>
          </div>
        )}
      </Chapter>
      <Chapter layer={living} report={report} ground="b" side="right">
        <RingList rings={rings} hasLines={facts.history.hasLines} />
      </Chapter>
      <Chapter layer={sapwood} report={report} ground="a" side="left">
        <Stack languages={languages} stack={stack} />
        <Branches structure={structure} repo={facts.repo} />
      </Chapter>
      <Chapter layer={heartwood} report={report} ground="b" side="right">
        <Packages rows={packages} takenAt={facts.takenAt} />
        <Findings risks={risks} />
      </Chapter>
      <Steps steps={steps} repo={facts.repo} />
      <section className="leave on-a" aria-label="Guide, downloads and the next repository">
        <Guide report={report} />
        <Take report={report} />
        <div className="next-tree">
          <h2>Read the next tree</h2>
          <AddressBoard label="Address of another public repository" />
        </div>
      </section>
    </>
  );
}
