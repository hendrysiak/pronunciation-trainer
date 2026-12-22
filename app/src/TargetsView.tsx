import type { TargetView } from "@pronunciation-trainer/core";
import { strings } from "./strings";

/** The active Targets: each one's rung on the Exercise Ladder and its last score against the threshold. */
export function TargetsView({ targets }: { targets: TargetView[] }) {
  const t = strings.targets;
  return (
    <section class="card targets">
      <h2>{t.title}</h2>
      <p class="muted small">{t.intro}</p>
      {targets.length === 0 ? (
        <p class="notice">{t.empty}</p>
      ) : (
        <ol class="entries">
          {targets.map((target) => (
            <li key={target.code} class={`entry target ${target.score === null ? "" : target.score >= target.threshold ? "good" : "fair"}`}>
              <p class="entry-title">
                {target.measure === "indicative" && <span class="badge">{strings.indicativeBadge}</span>}{" "}
                {target.demoted && <span class="badge">{t.demoted}</span>} <strong>{target.title}</strong>
              </p>
              <p class="small">{t.rung(target.rungNumber, target.rungCount, t.rungs[target.rung] ?? target.rung)}</p>
              <div class="ladder" aria-hidden="true">
                {Array.from({ length: target.rungCount }, (_, i) => (
                  <span key={i} class={i < target.rungNumber ? "on" : ""} />
                ))}
              </div>
              {target.score === null ? (
                <p class="muted small">{t.noScore(target.threshold)}</p>
              ) : (
                <>
                  <p class="small">{t.score(target.score, target.threshold)}</p>
                  <progress max={100} value={target.score} aria-label={t.scoreLabel} />
                </>
              )}
              <p class="muted small">{target.code}</p>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
