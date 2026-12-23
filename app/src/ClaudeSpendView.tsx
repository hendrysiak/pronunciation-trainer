import { CLAUDE_PURPOSES, type ClaudeSpend } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import { loadClaudeSpend } from "./claude-spend";
import { day, dollars, strings } from "./strings";

/** What Claude has cost this month, read again whenever the Learner changes screens. */
export function ClaudeSpendView({ apiUrl, screen }: { apiUrl: string; screen: string }) {
  const [spend, setSpend] = useState<ClaudeSpend | "loading" | null>("loading");

  useEffect(() => {
    let live = true;
    loadClaudeSpend(apiUrl).then((result) => {
      if (!live) return;
      // A failed refresh keeps the last known amount.
      setSpend((last) => (result.kind === "ok" ? result.body : last === "loading" ? null : last));
    });
    return () => {
      live = false;
    };
  }, [apiUrl, screen]);

  const s = strings.claudeSpend;
  if (spend === "loading") return null;
  if (!spend) return <p class="muted small">{s.unknown}</p>;
  // The month counting began is incomplete, unless it began on the 1st.
  const partial = spend.since !== null && spend.since.startsWith(spend.month) && !spend.since.endsWith("-01");
  return (
    <details class="spend">
      <summary>{s.total(dollars(spend.usd))}</summary>
      <ul>
        {CLAUDE_PURPOSES.map((p) => (
          <li key={p}>
            <span>{s.purposes[p]}</span>
            <span>
              {dollars(spend.purposes[p].usd)} <span class="muted small">({s.calls(spend.purposes[p].calls)})</span>
            </span>
          </li>
        ))}
      </ul>
      <p class="muted small">
        {partial && `${s.since(day(spend.since!))} `}
        {s.estimate}
      </p>
    </details>
  );
}
