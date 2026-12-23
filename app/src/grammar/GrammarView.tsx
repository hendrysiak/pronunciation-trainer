import { grammarItem, loadGrammarCatalogue, MIN_GRAMMAR_OPPORTUNITIES, type GrammarMistake, type GrammarProfileEntry, type GrammarResponse, type GrammarTargetView } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import grammarJson from "../../../content/grammar-catalogue.v1.json";
import type { ApiResult } from "../api";
import { day, strings } from "../strings";
import { loadGrammar } from "./api";

export const grammarCatalogue = loadGrammarCatalogue(grammarJson);

/** The Grammar Profile screen, with the way into the Grammar Check until it has been taken. */
export function GrammarView(props: {
  apiUrl: string;
  signIn: string;
  /** Texts Claude has not checked yet; the profile is read again when that changes. */
  waiting: number;
  startCheck: () => void;
  practise: (target: GrammarTargetView) => void;
}) {
  const { apiUrl, signIn, waiting, startCheck, practise } = props;
  const t = strings.grammar;
  const [loaded, setLoaded] = useState<ApiResult<GrammarResponse> | "loading">("loading");
  const [load, setLoad] = useState(0);

  useEffect(() => {
    let live = true;
    // The profile stays in sight while it is read again.
    setLoaded((old) => (old !== "loading" && old.kind === "ok" ? old : "loading"));
    void loadGrammar(apiUrl).then((r) => live && setLoaded(r));
    return () => {
      live = false;
    };
  }, [apiUrl, load, waiting]);

  if (loaded === "loading") return <p aria-busy="true">{t.loading}</p>;
  if (loaded.kind !== "ok") {
    const f = strings.profileFailure;
    return (
      <section class="card problem" role="alert">
        <h2>{t.title}</h2>
        <p>{loaded.kind !== "error" ? f[loaded.kind] : loaded.error === "storage_not_configured" ? f.notConfigured : f.server(loaded.status)}</p>
        <div class="actions">
          {loaded.kind === "signed-out" && <a class="button" href={signIn}>{strings.signIn}</a>}
          <button type="button" onClick={() => setLoad((n) => n + 1)}>{strings.retry}</button>
        </div>
      </section>
    );
  }

  const { from, to, checkedAt, entries } = loaded.body.profile;
  const { targets } = loaded.body;
  const wrong = entries.filter((e) => e.frequency !== null && e.errors > 0);
  const right = entries.filter((e) => e.frequency !== null && e.errors === 0);
  const unsure = entries.filter((e) => e.frequency === null);
  return (
    <>
      {checkedAt === null && (
        <section class="card">
          <h2>{t.check.title}</h2>
          <p>{t.check.intro}</p>
          <div class="actions">
            <button type="button" class="primary" onClick={startCheck}>{t.check.start}</button>
          </div>
        </section>
      )}
      {(targets.length > 0 || checkedAt !== null) && <GrammarTargets targets={targets} practise={practise} />}
      <section class="card profile">
        <h2>{t.title}</h2>
        <p class="muted small">{t.intro(day(from), day(to))}</p>
        {waiting > 0 && <p class="notice small" role="status">{t.waiting(waiting)}</p>}
        {entries.every((e) => e.opportunities === 0) && <p class="notice">{t.empty}</p>}

        {wrong.length > 0 && (
          <>
            <h3>{strings.measuredTitle}</h3>
            <ol class="entries">{wrong.map((e) => <Entry key={e.code} entry={e} />)}</ol>
          </>
        )}
        {right.length > 0 && (
          <>
            <h3>{t.rightTitle}</h3>
            <ul class="waiting">
              {right.map((e) => (
                <li key={e.code}>
                  <span>{e.title}</span>
                  <span class="muted small">{t.right(e.opportunities)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
        {unsure.length > 0 && (
          <>
            <h3>{strings.waitingTitle}</h3>
            <p class="muted small">{t.waitingIntro(MIN_GRAMMAR_OPPORTUNITIES)}</p>
            <ul class="waiting">
              {unsure.map((e) => (
                <li key={e.code}>
                  <span>{e.title}</span>
                  <span class="muted small">{strings.soFar(e.opportunities, MIN_GRAMMAR_OPPORTUNITIES)}</span>
                  <Mistakes examples={e.examples} />
                </li>
              ))}
            </ul>
          </>
        )}
        <div class="actions">
          <button type="button" onClick={() => setLoad((n) => n + 1)}>{strings.reload}</button>
        </div>
      </section>
    </>
  );
}

function GrammarTargets({ targets, practise }: { targets: GrammarTargetView[]; practise: (target: GrammarTargetView) => void }) {
  const t = strings.grammar.targets;
  return (
    <section class="card targets">
      <h2>{t.title}</h2>
      <p class="muted small">{t.intro}</p>
      {targets.length === 0 && <p class="notice">{t.empty(MIN_GRAMMAR_OPPORTUNITIES)}</p>}
      <ol class="entries">
        {targets.map((target) => (
          <li key={target.code} class={`entry target ${target.waiting ? "good" : ""}`}>
            <p class="entry-title">
              {target.isNew && <span class="badge">{t.isNew}</span>} <strong>{target.title}</strong>
            </p>
            {target.waiting ? (
              <p class="small">{t.waiting}</p>
            ) : (
              <>
                <p class="small">{strings.targets.rung(target.rungNumber, target.rungCount, strings.grammar.rungs[target.rung])}</p>
                <div class="ladder" aria-hidden="true">
                  {Array.from({ length: target.rungCount }, (_, i) => <span key={i} class={i < target.rungNumber ? "on" : ""} />)}
                </div>
                <p class="muted small">{target.last ? t.last(target.last.correct, target.last.total) : t.noSession}</p>
                {target.passedInARow > 0 && <p class="small">{strings.targets.inARow(target.passedInARow)}</p>}
                <div class="actions">
                  <button type="button" class="primary" onClick={() => practise(target)}>{strings.targets.practise}</button>
                </div>
              </>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** The latest error stays in sight; the rule and the earlier ones open with a tap. */
function Entry({ entry }: { entry: GrammarProfileEntry }) {
  const band = entry.frequency! >= 0.4 ? "weak" : entry.frequency! >= 0.15 ? "fair" : "good";
  return (
    <li class={`entry ${band}`}>
      <details>
        <summary>
          <span class="entry-title">{entry.title}</span>
          <span class="entry-freq">{strings.frequency(entry.errors, entry.opportunities)}</span>
        </summary>
        <p class="muted small">{strings.priority(entry.priority)}</p>
        <p lang="pl">{grammarItem(grammarCatalogue, entry.code).explanation}</p>
        <Mistakes examples={entry.examples.slice(0, -1)} />
      </details>
      <Mistakes examples={entry.examples.slice(-1)} />
    </li>
  );
}

/** The Learner's own sentences, each with the corrected one under it, latest first. */
function Mistakes({ examples }: { examples: GrammarMistake[] }) {
  const t = strings.grammar;
  if (examples.length === 0) return null;
  return (
    <ul class="mistakes" lang="en">
      {[...examples].reverse().map((x, i) => (
        <li key={i}>
          <p><span class="mark weak" role="img" aria-label={t.yours}>✗</span> {x.sentence}</p>
          <p><span class="mark good" role="img" aria-label={t.corrected}>✓</span> {x.corrected}</p>
        </li>
      ))}
    </ul>
  );
}
