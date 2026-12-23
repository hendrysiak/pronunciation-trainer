import type { AttemptSubmission, RangeFeedback, RangeTextSubmission } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Card } from "../practice/Card";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { strings } from "../strings";
import type { createTextQueue, Outcome } from "../text-queue";

export type TalkQueue = ReturnType<typeof createTextQueue<RangeTextSubmission, RangeFeedback>>;

export interface TalkAnalysis {
  /** Null before the conversation has ended. */
  outcome: Outcome<RangeFeedback> | "working" | null;
  start: (talk: RangeTextSubmission) => void;
  retry: () => void;
}

/** Sends a finished conversation to Claude. It arrives also when the Learner leaves; only the answer is then not shown. */
export function useTalkAnalysis(queue: TalkQueue): TalkAnalysis {
  const [outcome, setOutcome] = useState<TalkAnalysis["outcome"]>(null);
  const sent = useRef<RangeTextSubmission | null>(null);
  const unwatch = useRef<() => void>(() => {});
  useEffect(() => () => unwatch.current(), []);

  function start(talk: RangeTextSubmission) {
    sent.current = talk;
    setOutcome("working");
    unwatch.current = queue.add(talk, setOutcome);
  }

  return { outcome, start, retry: () => sent.current && start(sent.current) };
}

/**
 * After a conversation: the phrases and structures the Learner used, tries with
 * their correction, and up to 3 of their sentences in a richer version, which
 * can be said aloud. Saying one is practice and does not count as a use.
 */
export function TalkFeedback(props: {
  analysis: TalkAnalysis;
  apiUrl: string;
  scorer: Scorer;
  voice: ModelVoice;
  signIn: string;
  keep: (submission: AttemptSubmission) => void;
}) {
  const { analysis, ...exercise } = props;
  const { outcome, retry } = analysis;
  const t = strings.richer;
  const [saying, setSaying] = useState<number | null>(null);
  if (outcome === null) return null;
  if (outcome === "working") return <Section><p class="muted" role="status" aria-busy="true">{t.working}</p></Section>;
  if (outcome.kind === "failed") {
    const { problem, kept } = outcome;
    const final = problem.kind === "error" && (problem.error === "daily_limit" || problem.error === "llm_not_configured" || problem.status === 400 || problem.status === 413);
    return (
      <Section>
        <p role="status">{problem.kind === "signed-out" ? t.signedOut : final ? t.unavailable : t.failed}</p>
        {kept && <p class="muted small">{t.kept}</p>}
        <div class="actions">
          {problem.kind === "signed-out" && <a class="button" href={exercise.signIn} target="_blank" rel="noopener">{strings.signIn}</a>}
          {!final && <button type="button" onClick={retry}>{strings.retry}</button>}
        </div>
      </Section>
    );
  }

  const { uses, tries, suggestions, phrases } = outcome.body;
  return (
    <Section>
      {uses.length + tries.length + suggestions.length + phrases.length === 0 && <p role="status">{t.nothing}</p>}
      {uses.length > 0 && (
        <>
          <h4>{t.uses}</h4>
          <ul class="richer">
            {uses.map((u) => (
              <li key={u.title} lang="en"><strong>✓ {u.title}</strong><p>{u.sentence}</p></li>
            ))}
          </ul>
        </>
      )}
      {phrases.length > 0 && (
        <>
          <h4>{t.phrases}</h4>
          <ul class="richer">
            {phrases.map((u) => (
              <li key={u.title} lang="en"><strong>✓ {u.title}</strong><p>{u.sentence}</p></li>
            ))}
          </ul>
        </>
      )}
      {tries.length > 0 && (
        <>
          <h4>{t.tries}</h4>
          <p class="muted small">{t.triesHint}</p>
          <ul class="richer">
            {tries.map((u, i) => (
              <li key={i} lang="en"><strong>{u.title}</strong><p class="muted">{u.sentence}</p><p>→ {u.corrected}</p></li>
            ))}
          </ul>
        </>
      )}
      {suggestions.length > 0 && (
        <>
          <h4>{t.suggestions}</h4>
          <ul class="richer">
            {suggestions.map((s, i) => (
              <li key={i}>
                <strong lang="en">{s.title}</strong>
                <p class="muted" lang="en">{t.said} {s.sentence}</p>
                <p lang="en">→ {s.richer}</p>
                <p class="small" lang="pl">{s.note}</p>
                {saying === i ? (
                  <div class="notice practice">
                    <Card {...exercise} card={{ kind: "phrase", text: s.richer }} title={t.sayTitle} nextLabel={t.close} item={null} next={() => setSaying(null)} />
                    <div class="actions">
                      <button type="button" onClick={() => setSaying(null)}>{t.close}</button>
                    </div>
                  </div>
                ) : (
                  <button type="button" onClick={() => setSaying(i)}>{t.say}</button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}
    </Section>
  );
}

function Section({ children }: { children: ComponentChildren }) {
  return (
    <section class="talk-feedback">
      <h3>{strings.richer.title}</h3>
      {children}
    </section>
  );
}
