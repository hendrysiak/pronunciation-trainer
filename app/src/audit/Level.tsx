import type { Judgement, LevelEstimate } from "@pronunciation-trainer/core";
import { strings } from "../strings";

/** A CEFR level with how sure it is. */
export function Level({ estimate }: { estimate: LevelEstimate | null }) {
  const t = strings.audit;
  if (!estimate) return <span class="muted">{strings.trend.noData}</span>;
  return (
    <span class="cefr">
      <strong>{t.level(estimate.level)}</strong> <span class="muted small">{t.confidence[estimate.confidence]}</span>
    </span>
  );
}

/** Claude's judgement by the rubric: a level, a comment and the Learner's words for each criterion. */
export function Judgements({ criteria }: { criteria: Record<string, Judgement> }) {
  const t = strings.audit;
  return (
    <ul class="judgements">
      {Object.entries(criteria).map(([name, { level, comment, quotes }]) => (
        <li key={name}>
          <p><strong>{t.criteria[name]}</strong> <span class="badge">{t.level(level)}</span></p>
          <p lang="pl">{comment}</p>
          {quotes.length > 0 && <p class="muted small" lang="en">{quotes.map((q) => `“${q}”`).join(" · ")}</p>}
        </li>
      ))}
    </ul>
  );
}
