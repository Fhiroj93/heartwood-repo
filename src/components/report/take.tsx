"use client";

import { useEffect, useRef, useState } from "react";
import { fileName, handOver } from "@/lib/export/save";
import type { Facts } from "@/lib/facts";
import { whenNear } from "@/lib/motion/near";
import type { Report } from "@/lib/report";
import { badgeLine, reportLink, toMarkdown } from "@/lib/report/markdown";
import { DAY, drawSlice, NIGHT } from "@/lib/slice/shared";
import { woodFor } from "@/lib/slice/wood";
import { useTheme } from "@/lib/theme";
import { count } from "@/lib/words";
import { CopyButton } from "./copy-button";

/** A small print of the picture that people can download. */
function Print({ facts, rings, isNight }: { facts: Facts; rings: Report["rings"]; isNight: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const target = canvas.current;
    if (!target) return;
    let isCurrent = true;
    // It hangs at the very end of the report, so it is only drawn for people who get there.
    const giveUp = whenNear(target, async () => {
      const wood = await woodFor(facts);
      const ink = target.getContext("2d");
      if (!isCurrent || !ink) return;
      const density = Math.min(devicePixelRatio, 2);
      const size = Math.round(target.clientWidth * density);
      target.width = target.height = size;
      drawSlice(ink, { width: size, height: size, density, x: size / 2, y: size * 0.52, scale: size * 0.41, turn: 0, grown: 1, ground: 1, ...(isNight ? NIGHT : DAY) }, wood);
    });
    return () => {
      isCurrent = false;
      giveUp();
    };
  }, [facts, isNight]);

  return (
    <figure className="print">
      <canvas ref={canvas} aria-hidden="true" />
      <figcaption>
        {facts.repo.owner}/<strong>{facts.repo.name}</strong>
        <small>
          {count(rings.list.length, "ring")}, {count(rings.commits, "commit")}
        </small>
      </figcaption>
    </figure>
  );
}

export function Take({ report }: { report: Report }) {
  const { theme } = useTheme();
  const isNight = theme === "dark";
  const [state, setState] = useState<"idle" | "busy" | "failed">("idle");
  const { facts, rings } = report;
  const name = fileName(facts.repo.owner, facts.repo.name);
  const hasWood = rings.list.length > 0;

  async function savePicture() {
    setState("busy");
    try {
      const { makePoster } = await import("@/lib/export/poster");
      handOver(await makePoster(facts, isNight), `${name}-rings.png`);
      setState("idle");
    } catch {
      setState("failed");
    }
  }

  return (
    <div className="take" id="take">
      <h2>Take it with you</h2>
      {hasWood && <Print facts={facts} rings={rings} isNight={isNight} />}
      <ul>
        {hasWood && (
          <li>
            <p>
              The slice as a picture, 2400 × 3000 pixels, large enough to print.
              {state === "failed" && <strong role="alert"> Your browser could not make it. Close some tabs and try again.</strong>}
            </p>
            <button type="button" className="button" onClick={() => void savePicture()} disabled={state === "busy"}>
              {state === "busy" ? "Drawing it" : "Download the picture"}
            </button>
          </li>
        )}
        <li>
          <p>The whole report as Markdown, with every step and every file. Good for an issue or for your own notes.</p>
          <div className="step-actions">
            <button type="button" className="button" onClick={() => handOver(new Blob([toMarkdown(report)], { type: "text/markdown" }), `${name}-report.md`)}>
              Download the report
            </button>
            <CopyButton text={() => toMarkdown(report)} label="Copy it" className="text-button" />
          </div>
        </li>
        <li>
          <p>A badge for the README. It links to this report and says when it was made.</p>
          <CopyButton text={() => badgeLine(report)} label="Copy the badge line" className="text-button" />
        </li>
        <li>
          <p>The address of this report. Whoever opens it gets a fresh one.</p>
          <CopyButton text={() => reportLink(facts.repo)} label="Copy the address" className="text-button" />
        </li>
      </ul>
    </div>
  );
}
