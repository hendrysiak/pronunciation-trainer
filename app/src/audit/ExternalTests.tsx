import { EXTERNAL_TESTS, levelFromEfSet, type AuditsResponse, type ExternalTest } from "@pronunciation-trainer/core";
import { useMemo, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { day, strings } from "../strings";
import { sendExternal } from "./api";
import { AuditProblem } from "./AuditProblem";

const LINKS: Record<ExternalTest, string> = { "ef-set": "https://www.efset.org/", "vocabulary-size": "https://my.vocabularysize.com/" };

/** Results of tests taken elsewhere, entered by hand: the EF SET and the Vocabulary Size Test. */
export function ExternalTests(props: Pick<AuditsResponse, "external" | "efSetDue"> & { apiUrl: string; signIn: string; onChange: (changed: Pick<AuditsResponse, "external" | "efSetDue">) => void }) {
  const { external, efSetDue, apiUrl, signIn, onChange } = props;
  const t = strings.audit.external;
  return (
    <section class="card">
      <h2>{t.title}</h2>
      <p class="muted small">{t.intro}</p>
      {EXTERNAL_TESTS.map((test) => {
        const results = external.filter((e) => e.test === test);
        return (
          <div key={test} class="external-test">
            <h3>{t.tests[test]}</h3>
            <p class="small">{t.about[test]} <a href={LINKS[test]} target="_blank" rel="noopener">{t.open}</a></p>
            {test === "ef-set" && efSetDue && <p class="due">{t.due[efSetDue]}</p>}
            {results.length > 0 && (
              <ul class="due-list">
                {results.map((e) => (
                  <li key={e.id}>
                    <span>{day(e.at.slice(0, 10))}</span>
                    <strong>{test === "ef-set" ? t.efSet(e.score, strings.audit.level(levelFromEfSet(e.score))) : t.families(e.score)}</strong>
                    {(e.reading !== undefined || e.listening !== undefined) && <span class="muted small">{t.sections(e.reading, e.listening)}</span>}
                  </li>
                ))}
              </ul>
            )}
            <Entry test={test} {...{ apiUrl, signIn, onChange }} />
          </div>
        );
      })}
    </section>
  );
}

function Entry({ test, apiUrl, signIn, onChange }: { test: ExternalTest } & Pick<Parameters<typeof ExternalTests>[0], "apiUrl" | "signIn" | "onChange">) {
  const t = strings.audit.external;
  const [open, setOpen] = useState(false);
  const [count, setCount] = useState(0);
  // A new id for each result, the same one for every try to send it.
  const id = useMemo(() => crypto.randomUUID(), [count]);
  const [fields, setFields] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const efSet = test === "ef-set";
  const [min, max] = efSet ? [1, 100] : [100, 20_000];

  async function submit() {
    setBusy(true);
    setProblem(null);
    const number = (name: string) => (fields[name] ? { [name]: Number(fields[name]) } : {});
    const result = await sendExternal(apiUrl, { id, test, score: Number(fields.score), ...number("reading"), ...number("listening") });
    setBusy(false);
    if (result.kind !== "ok") return setProblem(result);
    setFields({});
    setCount(count + 1);
    setOpen(false);
    onChange(result.body);
  }

  if (!open) return <div class="actions"><button type="button" onClick={() => setOpen(true)}>{t.enter}</button></div>;
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      {(efSet ? (["score", "reading", "listening"] as const) : (["score"] as const)).map((name) => (
        <label key={name} class="field">
          <span>{name === "score" ? t.score[test] : t[name]}</span>
          <input type="number" inputmode="numeric" min={min} max={max} step={1} required={name === "score"} value={fields[name] ?? ""} onInput={(e) => setFields({ ...fields, [name]: e.currentTarget.value })} />
        </label>
      ))}
      {problem && <AuditProblem problem={problem} signIn={signIn} text={t.failed} />}
      <div class="actions">
        <button type="submit" class="primary" disabled={busy}>{busy ? strings.settings.saving : t.save}</button>
        <button type="button" onClick={() => setOpen(false)}>{strings.cancel}</button>
      </div>
    </form>
  );
}
