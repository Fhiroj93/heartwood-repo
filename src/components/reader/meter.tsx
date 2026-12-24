"use client";

import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { acceptToken, forgetToken, GitHubError, hasToken, readMeter, watchMeter } from "@/lib/github/client";
import { number } from "@/lib/words";

const clock = (at: number) => new Date(at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

/** Says how many questions GitHub still answers this hour, and lets people bring a token for more. */
export function Meter({ isOpen = false }: { isOpen?: boolean }) {
  const id = useId();
  const meter = useSyncExternalStore(watchMeter, readMeter, () => null);
  const isKnown = useSyncExternalStore(watchMeter, hasToken, () => false);
  const [token, setToken] = useState("");
  const [state, setState] = useState<"idle" | "checking">("idle");
  const [problem, setProblem] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setState("checking");
    setProblem("");
    try {
      await acceptToken(token);
      setToken("");
    } catch (error) {
      setProblem(error instanceof GitHubError ? error.message : "The token could not be checked. Try again.");
    }
    setState("idle");
  }

  return (
    <div className="meter">
      <p>
        {meter ? (
          <>
            GitHub still answers <strong>{number(meter.left)}</strong> of {number(meter.limit)} requests until {clock(meter.resetAt)}.
          </>
        ) : (
          "GitHub answers 60 requests an hour for free. One report takes about 7."
        )}
      </p>
      {isKnown ? (
        <button type="button" className="text-button" onClick={forgetToken}>
          Forget my token
        </button>
      ) : (
        <details open={isOpen}>
          <summary>Get 5,000 an hour with a token</summary>
          <form onSubmit={submit} autoComplete="off">
            <ol>
              <li>
                Open{" "}
                <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noreferrer">
                  the token page on GitHub
                </a>
                . Give it a name and tick no permission at all.
              </li>
              <li>Copy the token and paste it here.</li>
            </ol>
            <label htmlFor={id}>GitHub token</label>
            <input id={id} type="password" autoComplete="off" value={token} onChange={(event) => setToken(event.target.value)} required />
            <p>It goes straight from this browser to GitHub. It is never saved, and a reload forgets it.</p>
            {problem && <p role="alert">{problem}</p>}
            <button type="submit" className="button" disabled={state === "checking"}>
              {state === "checking" ? "Checking the token" : "Use this token"}
            </button>
          </form>
        </details>
      )}
    </div>
  );
}
