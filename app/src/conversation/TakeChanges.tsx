import { compareTakes, type Take } from "@pronunciation-trainer/core";
import { strings } from "../strings";

/** After a Second Take: what changed since the first one. It only says what is different, never whether it is good enough. */
export function TakeChanges(props: { first: Take; second: Parameters<typeof compareTakes>[1]; /** Claude is still looking at the second one. */ working: boolean }) {
  const { first, second, working } = props;
  const t = strings.talk.changes;
  const { suggestions, words, pace } = compareTakes(first, second);
  const weak = [
    [t.clear, words.clear],
    [t.stillWeak, words.stillWeak],
    [t.notSaid, words.notSaid],
  ] as const;
  return (
    <section class="talk-feedback take-changes">
      <h3>{t.title}</h3>
      {pace && (
        <table>
          <thead><tr><td /><th scope="col">{t.before}</th><th scope="col">{t.now}</th></tr></thead>
          <tbody>
            <tr><th scope="row">{t.rate}</th><td>{pace.before.wordsPerMinute}</td><td>{pace.now.wordsPerMinute}</td></tr>
            <tr><th scope="row">{t.pauses}</th><td>{pace.before.pausesPerMinute}</td><td>{pace.now.pausesPerMinute}</td></tr>
          </tbody>
        </table>
      )}
      {first.suggestions.length > 0 && (
        <>
          <h4>{t.suggestions}</h4>
          {suggestions ? (
            <ul class="richer">
              {suggestions.map((s, i) => (
                <li key={i}>
                  <strong lang="en">{s.title}</strong> <span class="muted small">{s.used ? t.used : t.notUsed}</span>
                  <p class="muted" lang="en">{s.richer}</p>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted small" role="status" aria-busy={working}>{working ? t.working : t.unknown}</p>
          )}
        </>
      )}
      {first.weakWords.length > 0 && (
        <>
          <h4>{t.words}</h4>
          <ul class="caught-list">
            {weak.map(([label, list]) => list.length > 0 && <li key={label}>{label} <span lang="en">{list.join(", ")}</span></li>)}
          </ul>
        </>
      )}
      {!pace && first.suggestions.length === 0 && first.weakWords.length === 0 && <p>{t.nothing}</p>}
    </section>
  );
}
