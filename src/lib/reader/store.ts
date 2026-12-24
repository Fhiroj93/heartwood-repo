"use client";

import { useSyncExternalStore } from "react";
import { EXAMPLES, findExample, type Example } from "@/data/examples";
import type { Facts } from "../facts";
import type { Address } from "../github/address";
import { GitHubError, type GitHubErrorKind } from "../github/client";
import type { Growth } from "../github/collect";
import type { StepId, StepReport } from "../github/steps";
import type { Report } from "../report";
import { remember, remembered } from "./keep";

/** What the page is doing right now: nothing yet, reading a repository, showing a report, or explaining a problem. */

export interface Reading {
  phase: "start" | "reading" | "ready" | "failed";
  address: Address | null;
  steps: Partial<Record<StepId, StepReport>>;
  /** Enough to draw the slice. It arrives before the report. */
  growth: Growth | null;
  report: Report | null;
  /** The report comes from a file on this site and not from GitHub. */
  isSaved: boolean;
  problem: { kind: GitHubErrorKind | "broken"; message: string; resetAt?: number } | null;
}

const START: Reading = { phase: "start", address: null, steps: {}, growth: null, report: null, isSaved: false, problem: null };

let reading = START;
let running: AbortController | null = null;
const listeners = new Set<() => void>();

function set(change: Partial<Reading>) {
  reading = { ...reading, ...change };
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useReading = () => useSyncExternalStore(subscribe, () => reading, () => START);

export const sameAddress = (a: Address | null, b: Address | null) => (a && b ? `${a.owner}/${a.name}`.toLowerCase() === `${b.owner}/${b.name}`.toLowerCase() : a === b);

async function loadExample({ name }: Example, signal: AbortSignal): Promise<Facts> {
  const response = await fetch(`/examples/${name}.json`, { signal });
  if (!response.ok) throw new GitHubError("offline", "The saved example did not load. Check your internet connection and try again.");
  return (await response.json()) as Facts;
}

function begin(change: Partial<Reading>): AbortSignal {
  running?.abort();
  running = new AbortController();
  set({ ...START, ...change });
  return running.signal;
}

/** The start page shows a real tree at once. If it does not load, the page works without it. */
export async function openStart() {
  if (reading.phase === "start" && reading.growth) return;
  const signal = begin({});
  try {
    const facts = remembered(EXAMPLES[0]) ?? (await loadExample(EXAMPLES[0], signal));
    if (!signal.aborted) set({ growth: facts });
  } catch {
    // Nothing to explain: the visitor did not ask for it.
  }
}

export async function open(address: Address, { isLive = false } = {}) {
  if (!isLive && sameAddress(reading.address, address) && reading.phase !== "failed") return;
  const signal = begin({ phase: "reading", address });
  const example = findExample(address);
  try {
    let facts = isLive ? null : remembered(address);
    let isSaved = false;
    if (!facts && example && !isLive) {
      facts = await loadExample(example, signal);
      isSaved = true;
    }
    if (!facts) {
      const { collect } = await import("../github/collect");
      facts = await collect(address, {
        signal,
        onStep: (step) => !signal.aborted && set({ steps: { ...reading.steps, [step.step]: step } }),
        onGrowth: (growth) => !signal.aborted && set({ growth }),
      });
      if (signal.aborted) return;
      remember(address, facts);
    }
    if (signal.aborted) return;
    if (!reading.growth) set({ growth: facts });
    const { analyse } = await import("../report");
    if (signal.aborted) return;
    set({ phase: "ready", report: analyse(facts), isSaved });
  } catch (error) {
    if (signal.aborted) return;
    const problem = error instanceof GitHubError ? { kind: error.kind, message: error.message, resetAt: error.resetAt } : { kind: "broken" as const, message: "Something in this repository surprised me, and I could not finish the report." };
    set({ phase: "failed", growth: null, problem });
  }
}

export const stopReading = () => running?.abort();
