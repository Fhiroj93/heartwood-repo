import type { CSSProperties } from "react";
import { onGitHub } from "@/lib/github/address";
import type { Structure } from "@/lib/report/structure";
import { count } from "@/lib/words";

type Branch = Structure["branches"][number];

/** A folder is a branch, and it is as thick as it has files. */
const thickness = (files: number, all: number) => Math.max(2, Math.round(2 + 13 * Math.sqrt(files / Math.max(1, all))));

function Twig({ branch, all, link }: { branch: Branch; all: number; link: (path: string) => string }) {
  return (
    <li style={{ "--thick": `${thickness(branch.files, all)}px` } as CSSProperties}>
      <p>
        <a href={link(branch.path)}>
          <code>{branch.name}/</code>
        </a>{" "}
        <span>{count(branch.files, "file")}</span>
        {branch.meaning && <em>{branch.meaning}</em>}
      </p>
      {branch.branches.length > 0 && (
        <ul>
          {branch.branches.map((child) => (
            <Twig key={child.path} branch={child} all={all} link={link} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function Branches({ structure, repo }: { structure: Structure; repo: { owner: string; name: string; branch: string } }) {
  const link = (path: string) => onGitHub(repo, "tree", path);
  const file = (path: string) => onGitHub(repo, "blob", path);
  const { branches, rootFiles, start, largest, files, folders } = structure;
  return (
    <>
      {start.length > 0 && (
        <div className="part">
          <h3>Where to start reading</h3>
          <ol className="start-here">
            {start.map(({ path, why }) => (
              <li key={path}>
                <a href={file(path)}>
                  <code>{path}</code>
                </a>
                <span>{why}</span>
              </li>
            ))}
          </ol>
        </div>
      )}
      {branches.length > 0 && (
        <div className="part">
          <h3>The branches</h3>
          <p>
            {count(files, "file")} in {count(folders, "folder")}. The thicker a branch, the more files grow on it.
          </p>
          <ul className="branches" style={{ "--thick": "15px" } as CSSProperties}>
            {branches.map((branch) => (
              <Twig key={branch.path} branch={branch} all={files} link={link} />
            ))}
          </ul>
        </div>
      )}
      {rootFiles.length > 0 && (
        <details className="part">
          <summary>Files at the top, and what they are for</summary>
          <dl className="root-files">
            {rootFiles.map(({ name, meaning }) => (
              <div key={name}>
                <dt>
                  <a href={file(name)}>
                    <code>{name}</code>
                  </a>
                </dt>
                <dd>{meaning}</dd>
              </div>
            ))}
          </dl>
        </details>
      )}
      {largest.length > 0 && (
        <details className="part">
          <summary>The largest code files</summary>
          <ul className="root-files">
            {largest.map(([path, bytes]) => (
              <li key={path}>
                <a href={file(path)}>
                  <code>{path}</code>
                </a>{" "}
                {Math.max(1, Math.round(bytes / 1024))} KB
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
