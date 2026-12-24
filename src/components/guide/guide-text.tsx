"use client";

import { Coded } from "@/components/report/coded";
import { CopyButton } from "@/components/report/copy-button";
import type { Facts } from "@/lib/facts";
import { onGitHub } from "@/lib/github/address";
import { guideText, type Guide } from "@/lib/guide/ask";
import { count } from "@/lib/words";

/** The answer of the model. It is shown as plain text, and every file in it was checked against the repository. */
export function GuideText({ guide, by, repo }: { guide: Guide; by: string; repo: Facts["repo"] }) {
  const { what, how, stops, words, first, unsure, invented } = guide;
  return (
    <article className="guide-text" aria-labelledby="guide-title">
      <h3 id="guide-title">{repo.name}, explained</h3>
      <p className="guide-what">
        <Coded text={what} />
      </p>
      <p>
        <Coded text={how} />
      </p>
      {stops.length > 0 && (
        <>
          <h4>Read in this order</h4>
          <ol>
            {stops.map(({ path, isFolder, why, look }) => (
              <li key={path}>
                <a href={onGitHub(repo, isFolder ? "tree" : "blob", path)}>
                  <code>{path}</code>
                </a>
                <p>
                  <Coded text={`${why} ${look}`} />
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
      {words.length > 0 && (
        <>
          <h4>Words to know</h4>
          <dl>
            {words.map(({ word, meaning }) => (
              <div key={word}>
                <dt>
                  <Coded text={word} />
                </dt>
                <dd>
                  <Coded text={meaning} />
                </dd>
              </div>
            ))}
          </dl>
        </>
      )}
      <h4>A first change</h4>
      <p>
        <Coded text={first} />
      </p>
      {unsure && (
        <>
          <h4>Ask somebody</h4>
          <p>
            <Coded text={unsure} />
          </p>
        </>
      )}
      <p className="guide-by">
        Written by {by}. A model can be wrong, so check what matters.
        {invented > 0 && ` It named ${count(invented, "file")} that ${invented === 1 ? "does" : "do"} not exist, and I took ${invented === 1 ? "it" : "them"} out.`}
      </p>
      <CopyButton text={() => guideText(guide, repo.name)} label="Copy the explanation" className="text-button" />
    </article>
  );
}
