import { AUDIENCES, leastRecent, MAX_VERSION_LENGTH, VERSION_SECONDS, type AttemptSubmission, type Audience, type ToneComment } from "@pronunciation-trainer/core";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { SavingNote } from "../conversation/SavingNote";
import { Failure } from "../grammar/Exercise";
import { Speak, transcript, useRecordings, type Speech } from "../grammar/Speech";
import { Card } from "../practice/Card";
import { strings } from "../strings";
import { commentVersions } from "./api";
import { situations } from "./content";
import type { SpeakingExerciseProps } from "./exercise";

type Result = "working" | { kind: "failed"; problem: ApiProblem } | { kind: "done"; comments: ToneComment[] };

/**
 * One message said to a friend, a colleague and a client. Then Claude comments
 * on the tone of each and gives a natural version to hear and repeat.
 */
export function ThreeWays({ state, apiUrl, signIn, scorer, voice, save, inPlan = false, onDone }: SpeakingExerciseProps) {
  const t = strings.speaking.threeWays;
  const s = strings.grammar.speaking;
  const id = useMemo(() => crypto.randomUUID(), []);
  // Fixed at the start: finishing one must not reorder the rest.
  const [queue] = useState(() => leastRecent(situations, state.speaking.situations));
  const [index, setIndex] = useState(0);
  const [versions, setVersions] = useState<Partial<Record<Audience, string>>>({});
  const [current, setCurrent] = useState<AttemptSubmission[] | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [did, setDid] = useState(false);
  const recordings = useRecordings(save, id);
  // The Learner's own words are natural speech, so their sounds feed the Error Profile, like a conversation's.
  const speech: Speech = { scorer, voice, activity: "free-practice", keep: recordings.keep };

  const situation = queue[index % queue.length]!;
  const audience = AUDIENCES.find((a) => versions[a] === undefined);
  const step = audience ? AUDIENCES.indexOf(audience) : AUDIENCES.length;
  const said = current ? transcript(current).slice(0, MAX_VERSION_LENGTH) : "";

  const card = useRef<HTMLElement>(null);
  useEffect(() => card.current?.scrollIntoView(), [index, step, result !== null && result !== "working"]);
  useEffect(() => () => voice.stop(), []);

  async function comment(all: Record<Audience, string>) {
    setResult("working");
    const answer = await commentVersions(apiUrl, { situation: situation.id, versions: all });
    if (answer.kind !== "ok") return setResult({ kind: "failed", problem: answer });
    state.set(answer.body.speaking);
    setDid(true);
    setResult({ kind: "done", comments: answer.body.comments });
  }

  function next() {
    const all = { ...versions, [audience!]: said };
    setVersions(all);
    setCurrent(null);
    if (step === AUDIENCES.length - 1) void comment(all as Record<Audience, string>);
  }

  function another() {
    voice.stop();
    setIndex(index + 1);
    setVersions({});
    setCurrent(null);
    setResult(null);
  }

  return (
    <section class="card check-card" ref={card}>
      <h2>{situation.title}</h2>
      <p lang="en">{situation.situation}</p>
      {audience ? (
        <>
          <progress max={AUDIENCES.length} value={step} aria-label={t.progressLabel} />
          <p class="muted small">{t.ask(VERSION_SECONDS)}</p>
          <p class="sentence" lang="en">{t.to(situation[audience])}</p>
          {current && <p>{s.heard} <span lang="en">{said}</span></p>}
          <Speak
            key={`${index}-${step}`}
            speech={speech}
            signIn={signIn}
            seconds={VERSION_SECONDS}
            label={current ? s.again : s.speak}
            next={said !== "" && <button type="button" class="primary" onClick={next}>{step === AUDIENCES.length - 1 ? t.finish : strings.grammar.practice.next}</button>}
            heard={(attempts) => setCurrent(attempts)}
          />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(did)}>{inPlan && !did ? strings.plan.skip : strings.speaking.leave}</button>
            {step === 0 && !current && <button type="button" class="link" onClick={another}>{t.another}</button>}
          </div>
        </>
      ) : result === "working" || result === null ? (
        <p aria-busy="true">{t.working}</p>
      ) : result.kind === "failed" ? (
        <>
          <Failure problem={result.problem} signIn={signIn} retry={() => void comment(versions as Record<Audience, string>)} text={t.failed} />
          <div class="actions">
            <button type="button" class="link" onClick={() => onDone(did)}>{inPlan ? strings.plan.continue : strings.speaking.leave}</button>
          </div>
        </>
      ) : (
        <>
          <p class="muted small">{t.toneOnly}</p>
          {result.comments.map((c) => (
            <Comment key={c.audience} comment={c} said={versions[c.audience]!} apiUrl={apiUrl} signIn={signIn} scorer={scorer} voice={voice} keep={(a) => recordings.keep([a])} />
          ))}
          <div class="actions">
            <button type="button" class="primary" onClick={() => onDone(true)}>{inPlan ? strings.plan.continue : strings.speaking.back}</button>
            <button type="button" onClick={another}>{t.another}</button>
          </div>
        </>
      )}
      <SavingNote status={recordings.status} retry={recordings.retry} />
    </section>
  );
}

/** What Claude says about one version, with a natural one to hear and say aloud. */
function Comment(props: { comment: ToneComment; said: string } & Omit<Parameters<typeof Card>[0], "card" | "title" | "nextLabel" | "item" | "next">) {
  const { comment, said, ...exercise } = props;
  const t = strings.speaking.threeWays;
  const p = strings.practice;
  const [saying, setSaying] = useState(false);
  const { natural } = comment;
  return (
    <div class="tone">
      <h3>{t.audiences[comment.audience]} <span class={`badge ${comment.tone === "fits" ? "good" : "fair"}`}>{t.tones[comment.tone]}</span></h3>
      <p class="muted" lang="en">{strings.richer.said} {said}</p>
      <p class="tip" lang="pl">{comment.comment}</p>
      <p lang="en">→ {natural}</p>
      {saying ? (
        <div class="notice practice">
          <Card {...exercise} card={{ kind: "phrase", text: natural }} title={t.natural} nextLabel={strings.richer.close} item={null} next={() => setSaying(false)} />
          <div class="actions">
            <button type="button" onClick={() => setSaying(false)}>{strings.richer.close}</button>
          </div>
        </div>
      ) : (
        <div class="actions">
          <button type="button" aria-label={p.listenLabel(natural)} onClick={() => void exercise.voice.play(natural, false)}>▶ {p.listen}</button>
          <button type="button" onClick={() => setSaying(true)}>{strings.richer.say}</button>
        </div>
      )}
    </div>
  );
}
