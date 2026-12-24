import { Fragment, type CSSProperties } from "react";
import type { Address } from "@/lib/github/address";

/** About how wide the letters of the boldest cut are, in parts of the type size. */
const widthOf = (text: string) => [...text].reduce((sum, letter) => sum + (/[ijlI.]/.test(letter) ? 0.31 : /[frt-]/.test(letter) ? 0.45 : /[mwMW]/.test(letter) ? 0.9 : /[A-Z\d]/.test(letter) ? 0.68 : 0.61), 0);

/** Names have 1 to 100 letters. The type is as large as the longest part allows, and lines only break where a name has a natural gap. */
export function RepoName({ owner, name }: Address) {
  const parts = name.split(/(?<=[-_.])/);
  const wide = Math.max(3.5, Math.min(widthOf(name), Math.max(7.3, ...parts.map(widthOf))));
  return (
    <h1 id="top-title" className="repo-name" style={{ "--wide": wide.toFixed(2) } as CSSProperties}>
      <span>{owner}/</span>{" "}
      {parts.map((part, index) => (
        <Fragment key={index}>
          {part}
          <wbr />
        </Fragment>
      ))}
    </h1>
  );
}
