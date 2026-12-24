"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";
import { addressFromPath, addressPath, readAddress } from "@/lib/github/address";
import { open } from "@/lib/reader/store";

/** The board where people write the address. It takes every form in which addresses are copied. */
export function AddressBoard({ start = "", label = "Address of a public repository" }: { start?: string; label?: string }) {
  const id = useId();
  const router = useRouter();
  const [text, setText] = useState(start);
  const [problem, setProblem] = useState("");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = readAddress(text);
    if (!result.ok) return setProblem(result.message);
    setProblem("");
    const path = addressPath(result.address);
    const shown = addressFromPath(location.pathname);
    // The same address again means: look once more.
    if (shown?.ok && addressPath(shown.address).toLowerCase() === path.toLowerCase()) void open(result.address, { isLive: true });
    else router.push(path);
    scrollTo({ top: 0, behavior: "smooth" });
  }

  return (
    <form className="board" onSubmit={submit} noValidate>
      <label htmlFor={id}>{label}</label>
      <div className="board-row">
        <input id={id} name="repo" type="text" inputMode="url" autoComplete="off" autoCapitalize="none" autoCorrect="off" spellCheck={false} placeholder="github.com/owner/name" value={text} onChange={(event) => setText(event.target.value)} aria-invalid={problem ? true : undefined} aria-describedby={problem ? `${id}-problem` : undefined} />
        <button type="submit" className="button">
          Read this repo
        </button>
      </div>
      <p id={`${id}-problem`} className="board-problem" role="alert">
        {problem}
      </p>
    </form>
  );
}
