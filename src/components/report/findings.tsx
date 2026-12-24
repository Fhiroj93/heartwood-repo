import type { Finding } from "@/lib/report/security";

/** Places that may be a problem, always with a way to find out. */
export function Findings({ risks }: { risks: Finding[] }) {
  if (!risks.length) return null;
  return (
    <div className="part">
      <h3>Possible security issues</h3>
      <p>Fixed rules found these places. Each one is a reason to look. None of them is a proof.</p>
      <ul className="findings">
        {risks.map(({ id, title, where, detail, check, isSerious }) => (
          <li key={id} data-serious={isSerious || undefined}>
            <h4>
              {title}
              {isSerious && <small>Look here first</small>}
            </h4>
            <p>
              <code>{where}</code>
            </p>
            <p>{detail}</p>
            <p>
              <strong>How to check:</strong> {check}
            </p>
          </li>
        ))}
      </ul>
    </div>
  );
}
