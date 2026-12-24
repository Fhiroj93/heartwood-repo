import type { Metadata } from "next";
import Link from "next/link";
import { exampleWood } from "@/lib/slice/example";
import { contour } from "@/lib/slice/plain";

export const metadata: Metadata = { title: "No trail here" };

const AGES = [0.08, 0.2, 0.34, 0.47, 0.6, 0.72, 0.84, 0.94, 1.02];

/** Only dashed lines show where a tree could stand. */
export default function NotFound() {
  const wood = exampleWood();
  return (
    <main className="small-page lost on-a" id="content" tabIndex={-1}>
      <svg className="lost-slice" viewBox="0 0 900 900" aria-hidden="true">
        {AGES.map((age) => (
          <path key={age} d={contour(wood, age, { x: 450, y: 480, scale: 400, turn: 0 }, 72)} />
        ))}
      </svg>
      <h1>No trail here.</h1>
      <p>Nothing grows at this address. It may have a typing mistake, or the page has moved.</p>
      <Link href="/" className="button">
        Go back to the start
      </Link>
    </main>
  );
}
