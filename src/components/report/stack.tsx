import type { CSSProperties } from "react";
import type { Language, StackItem } from "@/lib/report/stack";

/** Languages as one beam, cut into pieces, and the tools with the file that proves each of them. */
export function Stack({ languages, stack }: { languages: Language[]; stack: StackItem[] }) {
  if (!languages.length && !stack.length) return null;
  const percent = (share: number) => (share < 0.01 ? "under 1%" : `${Math.round(share * 100)}%`);
  return (
    <div className="part">
      <h3>Built with</h3>
      {languages.length > 0 && (
        <>
          <div className="beam" aria-hidden="true">
            {languages.map(({ name, share }) => (
              <i key={name} style={{ "--share": share } as CSSProperties} />
            ))}
          </div>
          <ul className="languages">
            {languages.map(({ name, share }) => (
              <li key={name}>
                {name} <small>{percent(share)}</small>
              </li>
            ))}
          </ul>
        </>
      )}
      {stack.length > 0 && (
        <dl className="stack">
          {stack.map(({ name, what, evidence }) => (
            <div key={name}>
              <dt>{name}</dt>
              <dd>
                {what} <small>Found: {evidence}</small>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
