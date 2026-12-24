import Link from "next/link";
import { EXAMPLES } from "@/data/examples";
import { addressPath } from "@/lib/github/address";
import { AddressBoard } from "./address-board";

/** The left half of the first screen, before anybody has asked for anything. */
export function Welcome() {
  return (
    <>
      <h1 id="top-title">
        Read a repo <br />
        like a tree.
      </h1>
      <p className="lead">Paste a GitHub address. Its history grows into a slice of wood, and you get a report: what is healthy, what is not, and what to fix first.</p>
      <AddressBoard />
      <div className="examples">
        <h2>Or open one that is saved here</h2>
        <ul>
          {EXAMPLES.map((example) => (
            <li key={example.name}>
              <Link href={addressPath(example)} prefetch={false}>
                {example.owner === example.name ? example.name : `${example.owner}/${example.name}`}
              </Link>
              <span>{example.line}</span>
            </li>
          ))}
        </ul>
      </div>
      <p className="plate-label">
        This is <strong>expressjs/express</strong>. Each ring is three months of work. Wide rings were busy, knots are releases, and the green edge is alive.
      </p>
    </>
  );
}
