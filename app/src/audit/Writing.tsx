import { WRITING_LIMITS, type AuditView, type WritingResult } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import type { GrammarQueue } from "../grammar/queue";
import { Line } from "../grammar/Exercise";
import { strings } from "../strings";
import { sendWriting } from "./api";
import { AuditProblem } from "./AuditProblem";
import { Judgements } from "./Level";

/** What to aim for; the text is accepted from WRITING_LIMITS.minWords on. */
const SUGGESTED_WORDS = "120–180";

/** The writing task. What is written stays on this device until it is scored. */
export function Writing(props: { audit: AuditView; apiUrl: string; signIn: string; analyse: GrammarQueue["add"]; onChange: (audit: AuditView) => void; onDone: () => void }) {
  const { audit, apiUrl, signIn, analyse, onChange, onDone } = props;
  const t = strings.audit;
  const task = audit.tasks.writing;
  const key = `audit-writing-${audit.id}`;
  const [text, setText] = useState(() => draft(key));
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ApiProblem | null>(null);
  const words = text.trim() === "" ? 0 : text.trim().split(/\s+/).length;

  async function submit() {
    setBusy(true);
    setProblem(null);
    const result = await sendWriting(apiUrl, audit.id, text);
    setBusy(false);
    if (result.kind !== "ok") return setProblem(result);
    analyse({ id: `${audit.id}-writing`, source: "writing", lines: [{ speaker: "partner", text: task.brief }, { speaker: "learner", text: text.trim() }] });
    keepDraft(key, null);
    onChange(result.body);
  }

  return (
    <section class="card check-card">
      <h2>{task.title}</h2>
      <p>{task.brief}</p>
      <ul>{task.points.map((p) => <li key={p}>{p}</li>)}</ul>
      {audit.writing ? (
        <>
          <WritingReview result={audit.writing} />
          <div class="actions"><button type="button" class="primary" onClick={onDone}>{t.backToAudit}</button></div>
        </>
      ) : (
        <form
          class="written"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <textarea
            rows={12}
            lang="en"
            aria-label={t.yourText}
            maxLength={WRITING_LIMITS.characters}
            autocomplete="off"
            autocorrect="off"
            spellcheck={false}
            disabled={busy}
            value={text}
            onInput={(e) => {
              setText(e.currentTarget.value);
              keepDraft(key, e.currentTarget.value);
            }}
          />
          <p class="muted small">{t.words(words, SUGGESTED_WORDS)}</p>
          {busy && <p aria-busy="true">{t.scoring}</p>}
          {problem && <AuditProblem problem={problem} signIn={signIn} text={t.writingFailed} retry={() => void submit()} />}
          <button type="submit" class="primary" disabled={busy || words < WRITING_LIMITS.minWords}>{t.sendWriting}</button>
          <div class="actions"><button type="button" class="link" disabled={busy} onClick={onDone}>{t.leaveWriting}</button></div>
        </form>
      )}
    </section>
  );
}

/** The text with its judgements and corrections. */
export function WritingReview({ result }: { result: WritingResult }) {
  const t = strings.audit;
  return (
    <>
      <Judgements criteria={result.criteria} />
      {result.corrections.length > 0 && (
        <>
          <h3>{t.corrections}</h3>
          <ul class="mistakes">
            {result.corrections.map((c, i) => (
              <li key={i}>
                <Line right={false} text={c.wrong} label={strings.grammar.practice.wrongForm} />
                <Line right text={c.right} label={strings.grammar.practice.rightForm} />
                <p class="small" lang="pl">{c.why}</p>
              </li>
            ))}
          </ul>
        </>
      )}
      <details class="rule">
        <summary>{t.yourText}</summary>
        <p lang="en" class="own-text">{result.text}</p>
      </details>
    </>
  );
}

function draft(key: string): string {
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

function keepDraft(key: string, text: string | null): void {
  try {
    if (text === null) localStorage.removeItem(key);
    else localStorage.setItem(key, text);
  } catch {
    // No storage: the text lives as long as the screen.
  }
}
