"use client";

import Link from "next/link";
import { EXAMPLES } from "@/data/examples";
import { addressPath, type Address } from "@/lib/github/address";
import type { Reading } from "@/lib/reader/store";
import { AddressBoard } from "./address-board";
import { Meter } from "./meter";

const TITLES: Record<NonNullable<Reading["problem"]>["kind"], string> = {
  missing: "No tree at this address.",
  limit: "GitHub needs a rest.",
  token: "The token does not work.",
  offline: "No path to GitHub.",
  busy: "GitHub is busy.",
  blocked: "This forest is closed.",
  empty: "Not planted yet.",
  cancelled: "Stopped.",
  unknown: "Something went wrong.",
  broken: "I got lost in there.",
};

/** Says what happened and what to do next. */
export function Failure({ address, problem, onRetry }: { address: Address; problem: NonNullable<Reading["problem"]>; onRetry: () => void }) {
  const { kind, message, resetAt } = problem;
  const isLimit = kind === "limit";
  const time = resetAt ? new Date(resetAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "";
  return (
    <>
      <h1 id="top-title" className="failure-title">
        {TITLES[kind]}
      </h1>
      <p className="lead" role="alert">
        {message} {isLimit && time && `It starts again at ${time}.`}
      </p>
      {isLimit ? (
        <>
          <p>You can wait, add a free token, or open one of the saved repositories. They need no request.</p>
          <Meter isOpen />
        </>
      ) : (
        <AddressBoard key={addressPath(address)} start={`${address.owner}/${address.name}`} label="Correct the address or try another one" />
      )}
      <p className="failure-more">
        <button type="button" className="text-button" onClick={onRetry}>
          Try again
        </button>
        {EXAMPLES.map((example) => (
          <Link key={example.name} href={addressPath(example)} prefetch={false} className="text-button">
            Open {example.name}
          </Link>
        ))}
      </p>
    </>
  );
}
