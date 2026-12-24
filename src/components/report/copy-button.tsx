"use client";

import { useEffect, useState } from "react";

/** Copies a text and says so for two seconds. */
export function CopyButton({ text, label, className = "button" }: { text: string | (() => string); label: string; className?: string }) {
  const [state, setState] = useState<"idle" | "done" | "failed">("idle");

  useEffect(() => {
    if (state === "idle") return;
    const timer = setTimeout(() => setState("idle"), 2400);
    return () => clearTimeout(timer);
  }, [state]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(typeof text === "string" ? text : text());
      setState("done");
    } catch {
      setState("failed");
    }
  }

  return (
    <button type="button" className={className} onClick={() => void copy()}>
      <span aria-live="polite">{{ idle: label, done: "Copied", failed: "Your browser does not allow copying" }[state]}</span>
    </button>
  );
}
