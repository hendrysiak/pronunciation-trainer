import { DAYS_TO_ACQUIRE, type RangeView } from "@pronunciation-trainer/core";
import { day, strings } from "../strings";
import type { LearnerRangeState } from "./use-range";

/** Acquired Items shown at once; the older ones open on a tap. */
const SHOWN_ACQUIRED = 5;

/** The Focus Items and Acquired Items with the Learner's own sentences, and the Range Pace with the reason it last changed. */
export function RangeProgress({ state: { range, reload } }: { state: LearnerRangeState }) {
  const t = strings.focus.progress;
  return (
    <section class="card focus">
      <h2>{t.title}</h2>
      {range === "loading" ? (
        <p aria-busy="true">{strings.focus.loading}</p>
      ) : range === "failed" ? (
        <>
          <p role="alert">{t.failed}</p>
          <div class="actions">
            <button type="button" onClick={reload}>{strings.retry}</button>
          </div>
        </>
      ) : (
        <Standing range={range} />
      )}
    </section>
  );
}

function Standing({ range: { pace, paceChange, focus, acquired } }: { range: RangeView }) {
  const t = strings.focus.progress;
  const older = acquired.slice(SHOWN_ACQUIRED);
  return (
    <>
      <h3>{t.now}</h3>
      {focus.length === 0 ? (
        <p class="notice">{t.nothingNow}</p>
      ) : (
        <ul class="richer">
          {focus.map(({ item, isNew, usedDays, sentence }) => (
            <li key={item.code}>
              <strong lang="en">{item.title}</strong> {isNew && <span class="badge">{strings.focus.isNew}</span>}
              <Sentence text={sentence} />
              <p class="muted small">{t.usedOn(usedDays, DAYS_TO_ACQUIRE)}</p>
            </li>
          ))}
        </ul>
      )}
      <h3>{t.acquired(acquired.length)}</h3>
      {acquired.length === 0 ? <p class="notice">{t.noneAcquired(DAYS_TO_ACQUIRE)}</p> : <Acquired items={acquired.slice(0, SHOWN_ACQUIRED)} />}
      {older.length > 0 && (
        <details class="area">
          <summary><span>{t.older(older.length)}</span></summary>
          <Acquired items={older} />
        </details>
      )}
      <h3>{t.pace(pace)}</h3>
      {paceChange && <p>{t.paceReasons[paceChange.reason](day(paceChange.on))}</p>}
      <p class="muted small">{t.paceRule}</p>
    </>
  );
}

function Acquired({ items }: { items: RangeView["acquired"] }) {
  return (
    <ul class="richer">
      {items.map(({ code, title, since, sentence }) => (
        <li key={code}>
          <strong lang="en">✓ {title}</strong> <span class="muted small">{strings.focus.progress.since(day(since))}</span>
          <Sentence text={sentence} />
        </li>
      ))}
    </ul>
  );
}

function Sentence({ text }: { text: string | null }) {
  return text === null ? null : <p lang="en">“{text}”</p>;
}
