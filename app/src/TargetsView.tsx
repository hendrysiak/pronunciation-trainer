import { SESSION_CARDS, type ParkedTargets, type ParkedView, type TargetView } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { day, strings } from "./strings";

/**
 * The active Targets, each with its rung on the Exercise Ladder and its last
 * score against the threshold, then the ones that left the ladder and when
 * they are checked.
 */
export function TargetsView({ targets, parked, practise }: { targets: TargetView[]; parked: ParkedTargets; practise: ((target: TargetView) => void) | null }) {
  const t = strings.targets;
  const { waiting, consolidating, mastered, due } = parked;
  const dueNow = (code: string) => due.find((d) => d.code === code);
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
              <TargetStanding target={target} />
              {target.measure === "indicative" && <p class="muted small">{t.indicativeRule}</p>}
              <p class="muted small">{target.code}</p>
              {practise && (
                <div class="actions">
                  <button type="button" class="primary" onClick={() => practise(target)}>{t.practise}</button>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
      <Parked title={t.waitingTitle} intro={t.waitingIntro} list={waiting} detail={() => null} />
      <Parked
        title={t.consolidatingTitle}
        intro={t.consolidatingIntro}
        list={consolidating}
        detail={({ code, checksPassed, checkCount, nextCheckOn }) => {
          const check = dueNow(code);
          return `${t.checksPassed(checksPassed, checkCount)} · ${check ? (check.early ? t.checkEarly : t.checkDue) : t.nextCheck(day(nextCheckOn))}`;
        }}
      />
      <Parked
        title={t.masteredTitle}
        intro={t.masteredIntro}
        list={mastered}
        detail={({ code, checkedOn }) => `${t.lastCheck(day(checkedOn))}${dueNow(code) ? ` · ${t.checkDue}` : ""}`}
      />
    </section>
  );
}

/** Targets in one state outside the active ones; nothing when there are none. */
function Parked<T extends ParkedView>(props: { title: string; intro: string; list: T[]; detail: (target: T) => ComponentChildren }) {
  const { title, intro, list, detail } = props;
  if (list.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <p class="muted small">{intro}</p>
      <ul class="entries">
        {list.map((target) => (
          <li key={target.code} class="entry target">
            <p class="entry-title">
              {target.measure === "indicative" && <span class="badge">{strings.indicativeBadge}</span>} <strong>{target.title}</strong>
            </p>
            <p class="small">{detail(target)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

/** Where a Target stands: its rung, its last score against the threshold, and what is on the way to the next step. */
export function TargetStanding({ target }: { target: TargetView }) {
  const t = strings.targets;
  return (
    <>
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
      {target.passedInARow > 0 && <p class="small">{t.inARow(target.passedInARow)}</p>}
      {target.roundCards > 0 && <p class="small">{t.roundCards(Math.min(target.roundCards, SESSION_CARDS[target.rung]), SESSION_CARDS[target.rung])}</p>}
    </>
  );
}
