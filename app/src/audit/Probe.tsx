import { hasText, type AuditView, type ProbeSkill, type ProbeView } from "@pronunciation-trainer/core";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import { GapSentence } from "../grammar/Question";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import { askStage, sendAnswers } from "./api";
import { AuditProblem } from "./AuditProblem";
import { Level } from "./Level";

/** How often a text to listen to can be played. */
const PLAYS = 2;

/** One adaptive test: set after set of questions, each at the level the answers so far lead to, then the level and what was right. */
export function Probe(props: { audit: AuditView; skill: ProbeSkill; apiUrl: string; signIn: string; voice: ModelVoice; onChange: (audit: AuditView) => void; onDone: () => void }) {
  const { audit, skill, apiUrl, signIn, voice, onChange, onDone } = props;
  const t = strings.audit;
  const probe = audit.probes[skill];
  const [problem, setProblem] = useState<{ problem: ApiProblem; text: string; retry: () => void } | null>(null);
  const [sending, setSending] = useState(false);
  const live = useRef(true);
  const top = useRef<HTMLElement>(null);
  useEffect(() => () => void (live.current = false), []);

  async function run(request: () => Promise<ApiResult<AuditView>>, text: string) {
    setProblem(null);
    const result = await request();
    // Also when the screen is left meanwhile: the overview shows it.
    if (result.kind === "ok") onChange(result.body);
    else if (live.current) setProblem({ problem: result, text, retry: () => void run(request, text) });
  }

  const count = probe.stages.length;
  const last = probe.stages.at(-1);
  const asked = last && last.answers === null ? last : null;
  useEffect(() => {
    top.current?.scrollIntoView();
    if (probe.hasNext) void run(() => askStage(apiUrl, audit.id, skill, count), t.askFailed);
  }, [count, probe.hasNext]);

  async function answer(answers: (number | null)[]) {
    voice.stop();
    setSending(true);
    await run(() => sendAnswers(apiUrl, audit.id, skill, count - 1, answers), t.answersFailed);
    if (live.current) setSending(false);
  }

  return (
    <section class="card check-card" ref={top}>
      <h2>{t.skills[skill]}</h2>
      {probe.done ? (
        <>
          <p class="notice good">{t.probeDone} <Level estimate={probe.estimate} /></p>
          <ProbeReview probe={probe} />
          <div class="actions"><button type="button" class="primary" onClick={onDone}>{t.backToAudit}</button></div>
        </>
      ) : (
        <>
          <p class="muted small">{t.set(asked ? count : count + 1)} {t.probeHints[skill]}</p>
          {problem ? (
            <AuditProblem {...problem} signIn={signIn} />
          ) : (
            !asked && <p aria-busy="true">{t.writing}</p>
          )}
          {asked && <Questions key={count} skill={skill} stage={asked} voice={voice} busy={sending} send={(answers) => void answer(answers)} />}
          <div class="actions"><button type="button" class="link" onClick={onDone}>{t.leaveProbe}</button></div>
        </>
      )}
    </section>
  );
}

type Stage = ProbeView["stages"][number];

function Questions({ skill, stage, voice, busy, send }: { skill: ProbeSkill; stage: Stage; voice: ModelVoice; busy: boolean; send: (answers: (number | null)[]) => void }) {
  const t = strings.audit;
  /** Undefined until chosen; null for "I don't know". */
  const [chosen, setChosen] = useState<(number | null | undefined)[]>(() => stage.items.map(() => undefined));
  const [plays, setPlays] = useState(0);
  const [playing, setPlaying] = useState(false);
  const left = chosen.filter((c) => c === undefined).length;

  async function play() {
    setPlaying(true);
    setPlays(plays + 1);
    await voice.play(stage.text!, false, () => setPlaying(false)).catch(() => {
      // Nothing was heard, so it does not count.
      setPlaying(false);
      setPlays(plays);
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        send(chosen.map((c) => c ?? null));
      }}
    >
      {stage.title && <h3 lang="en">{stage.title}</h3>}
      {skill === "listening" ? (
        <div class="notice">
          <p>{t.listenHint}</p>
          <div class="actions">
            <button type="button" class="primary" disabled={playing || plays >= PLAYS} onClick={() => void play()}>▶ {playing ? t.playing : t.play(PLAYS - plays)}</button>
          </div>
        </div>
      ) : (
        stage.text && <Text text={stage.text} />
      )}
      {stage.items.map((item, i) => (
        <fieldset key={i} class="probe-item">
          <legend>
            <span class="muted small">{i + 1}.</span> {hasText(skill) ? <span lang="en">{item.question}</span> : <GapSentence prompt={item.question} />}
          </legend>
          {[...item.options, null].map((option, n) => {
            const value = option === null ? null : n;
            return (
              <label key={n} class="check">
                <input type="radio" name={`q${i}`} checked={chosen[i] === value} onChange={() => setChosen(chosen.map((c, j) => (j === i ? value : c)))} />
                {option === null ? <span class="muted">{t.dontKnow}</span> : <span lang="en">{option}</span>}
              </label>
            );
          })}
        </fieldset>
      ))}
      <div class="actions">
        <button type="submit" class="primary" disabled={left > 0 || busy}>{busy ? t.checking : left > 0 ? t.left(left) : t.checkSet}</button>
      </div>
    </form>
  );
}

function Text({ text }: { text: string }) {
  return <div class="probe-text" lang="en">{text.split(/\n+/).map((p, i) => <p key={i}>{p}</p>)}</div>;
}

/** Every set with its text, the right answers and why they are right. */
export function ProbeReview({ probe }: { probe: ProbeView }) {
  const t = strings.audit;
  return (
    <>
      {probe.stages.map((stage, n) => {
        const right = stage.items.filter((item, i) => stage.answers?.[i] === item.answer).length;
        return (
          <details key={n} class="rule">
            <summary>{t.setResult(n + 1, stage.level, right, stage.items.length)}</summary>
            {stage.text && <Text text={stage.text} />}
            <ol class="probe-review">
              {stage.items.map((item, i) => {
                const given = stage.answers?.[i] ?? null;
                return (
                  <li key={i}>
                    <p lang="en">{item.question}</p>
                    {given !== item.answer && <p><span class="mark weak" aria-hidden="true">✗</span> {given === null ? <span class="muted">{t.dontKnow}</span> : <span lang="en">{item.options[given]}</span>}</p>}
                    <p><span class="mark good" aria-hidden="true">✓</span> <span lang="en">{item.answer === undefined ? "" : item.options[item.answer]}</span></p>
                    {item.why && <p class="small" lang="pl">{item.why}</p>}
                  </li>
                );
              })}
            </ol>
          </details>
        );
      })}
    </>
  );
}
