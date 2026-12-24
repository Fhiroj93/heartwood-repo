"use client";

import { useEffect, useRef, useState } from "react";
import { PROVIDERS } from "@/lib/ai/providers";
import { toAiError, type AiConfig } from "@/lib/ai/types";
import type { Guide } from "@/lib/guide/ask";
import type { Report } from "@/lib/report";
import { count } from "@/lib/words";

type Work = { state: "idle" } | { state: "opening" } | { state: "reading" } | { state: "again" } | { state: "writing"; stops: number } | { state: "failed"; message: string };

/** The name people know. For an address of their own, that is the address. */
export function providerName({ provider, baseUrl }: AiConfig): string {
  if (provider !== "custom") return PROVIDERS[provider].label;
  try {
    return new URL(baseUrl ?? "").host;
  } catch {
    return "your own server";
  }
}

function wordsFor(work: Work, provider: string, hasGuide: boolean): string {
  switch (work.state) {
    case "opening":
      return "Opening the files on GitHub.";
    case "reading":
      return `${provider} is reading them.`;
    case "again":
      return `${provider} is busy. I am asking again.`;
    case "writing":
      return work.stops ? `Writing. ${count(work.stops, "place")} to visit so far.` : "Writing the explanation.";
    case "failed":
      return `${work.message}${hasGuide ? " The last explanation is still here." : ""}`;
    default:
      return hasGuide ? "The explanation is ready. You find it below." : "";
  }
}

/** Runs one request at a time. An old explanation stays until a new one is complete. */
export function useGuide(report: Report, session: AiConfig | null) {
  const [guide, setGuide] = useState<{ text: Guide; by: string } | null>(null);
  const [work, setWork] = useState<Work>({ state: "idle" });
  const request = useRef<AbortController | null>(null);
  const provider = session ? providerName(session) : "";

  useEffect(() => () => request.current?.abort(), []);

  async function start() {
    if (!session) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setWork({ state: "opening" });
    try {
      // Loaded on demand, so visitors who never use AI do not download it.
      const { askGuide } = await import("@/lib/guide/ask");
      const text = await askGuide(session, report, { signal, onProgress: (progress) => !signal.aborted && setWork(progress) });
      if (signal.aborted) return;
      setGuide({ text, by: `${provider}, ${session.model}` });
      setWork({ state: "idle" });
    } catch (caught) {
      if (signal.aborted) return;
      const { kind, message } = toAiError(caught);
      setWork({ state: "failed", message: kind === "busy" || kind === "quota" ? `${message} Another model from the list may answer at once.` : message });
    }
  }

  return {
    guide,
    provider,
    isBusy: work.state !== "idle" && work.state !== "failed",
    hasFailed: work.state === "failed",
    status: wordsFor(work, provider, guide !== null),
    start: () => void start(),
    stop: () => {
      request.current?.abort();
      setWork({ state: "idle" });
    },
  };
}
