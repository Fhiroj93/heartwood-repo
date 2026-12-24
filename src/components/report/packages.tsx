"use client";

import { useState } from "react";
import type { Registry, Severity } from "@/lib/facts";
import type { PackageRow } from "@/lib/report/packages";
import { readRange } from "@/lib/versions";
import { count, list, showDate } from "@/lib/words";

const FIRST = 8;

const PAGES: Partial<Record<Registry, (name: string) => string>> = {
  npm: (name) => `https://www.npmjs.com/package/${name}`,
  PyPI: (name) => `https://pypi.org/project/${name}/`,
};

const DANGER: Record<Severity, string> = { critical: "Critical", high: "High danger", medium: "Medium danger", low: "Low danger", unknown: "Danger not rated" };
const STEP = { major: "big step", minor: "middle step", patch: "small step" } as const;

/** How far the project is from the newest version, in a few words. */
function distance({ item, facts, behind }: PackageRow): string {
  if (!facts?.latest) return "not checked";
  if (behind) return `${count(behind.steps, STEP[behind.by])} behind`;
  return readRange(item.wanted, item.registry === "crates.io") ? "can use the newest" : "cannot be compared";
}

function Row({ row }: { row: PackageRow }) {
  const { item, version, facts, advisories, licenceNote, behind } = row;
  const page = PAGES[item.registry]?.(item.name);
  const name = <code>{item.name}</code>;
  const isInTrouble = advisories.some(({ fixIsAllowed }) => !fixIsAllowed) || Boolean(facts?.retired);
  return (
    <li data-state={isInTrouble ? "trouble" : behind?.by === "major" ? "old" : "fine"}>
      <p className="package-name">
        {page ? <a href={page}>{name}</a> : name}
        {item.use !== "run" && <small>{item.use === "develop" ? "only for developers" : "optional"}</small>}
      </p>
      <p className="package-move">
        <span>
          {version ?? (item.wanted || "any version")}
          {facts?.latest && facts.latest !== version && (
            <>
              {" "}
              <i aria-label="newest version">→</i> {facts.latest}
            </>
          )}
        </span>
        <small>{distance(row)}</small>
      </p>
      {(advisories.length > 0 || facts?.retired || licenceNote) && (
        <ul className="package-notes">
          {advisories.map(({ id, severity, summary, fixedIn, fixIsAllowed }) => (
            <li key={id}>
              <strong>{DANGER[severity]}.</strong> {summary.replace(/\.$/, "")} (<a href={`https://osv.dev/vulnerability/${id}`}>{id}</a>). {fixedIn ? `Repaired in ${fixedIn}.` : "There is no repaired version yet."}
              {fixIsAllowed && " New installations get it already."}
            </li>
          ))}
          {facts?.retired && (
            <li>
              <strong>Retired.</strong> The authors wrote: “{facts.retired}”
            </li>
          )}
          {licenceNote && (
            <li>
              <strong>Licence.</strong> {licenceNote}
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

/** Everything the project installs. Trouble comes first. */
export function Packages({ rows, takenAt }: { rows: PackageRow[]; takenAt: string }) {
  const [isOpen, setOpen] = useState(false);
  if (!rows.length) return null;
  const files = [...new Set(rows.map(({ item }) => item.file))];
  const shown = isOpen ? rows : rows.slice(0, FIRST);
  return (
    <div className="part">
      <h3>The packages it stands on</h3>
      <p>
        {count(rows.length, "package")} from {files.length > 3 ? `${files.length} files` : list(files)}, compared with the registries and the OSV database on {showDate(takenAt)}. A big step is a new major version. It may change how things work.
      </p>
      <ul className="packages">
        {shown.map((row) => (
          <Row key={row.key} row={row} />
        ))}
      </ul>
      {rows.length > FIRST && (
        <button type="button" className="text-button" onClick={() => setOpen(!isOpen)} aria-expanded={isOpen}>
          {isOpen ? "Show fewer" : `Show all ${rows.length}`}
        </button>
      )}
    </div>
  );
}
