import type { Rings } from "@/lib/rings/build";
import { keyMoments, ringText, ringTitle } from "@/lib/rings/story";
import { number } from "@/lib/words";

/** The slice in words: the few moments that matter, and every ring as a row for people who want the numbers. */
export function RingList({ rings, hasLines }: { rings: Rings; hasLines: boolean }) {
  const { list, unit } = rings;
  if (!list.length) return null;
  return (
    <div className="part">
      <h3>What the rings tell</h3>
      <ol className="moments">
        {keyMoments(rings).map(({ ring, why }) => (
          <li key={ring}>
            <strong>{ringTitle(list[ring], unit)}</strong>
            <p>
              <em>{why}.</em> {ringText(list[ring])}
            </p>
          </li>
        ))}
      </ol>
      <details>
        <summary>Every ring in numbers</summary>
        <div className="ring-table" role="region" aria-label="All rings" tabIndex={0}>
          <table>
            <thead>
              <tr>
                <th scope="col">Ring</th>
                <th scope="col">Commits</th>
                <th scope="col">People</th>
                {hasLines && <th scope="col">Lines added</th>}
                {hasLines && <th scope="col">Lines removed</th>}
                <th scope="col">Releases</th>
              </tr>
            </thead>
            <tbody>
              {list.toReversed().map((ring) => (
                <tr key={ring.start}>
                  <th scope="row">{ringTitle(ring, unit)}</th>
                  <td>{number(ring.commits)}</td>
                  <td>{ring.people.length}</td>
                  {hasLines && <td>{number(ring.added)}</td>}
                  {hasLines && <td>{number(ring.removed)}</td>}
                  <td>{ring.releases.length}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </div>
  );
}
