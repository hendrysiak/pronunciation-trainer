import { AUDIT_PARTS, PROBE_PART, PROBE_SKILLS, SPEAKING_TASKS, type AuditsResponse, type AuditView, type ProbeSkill, type SpeakingTaskKind } from "@pronunciation-trainer/core";
import type { ComponentChildren } from "preact";
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { ApiProblem, ApiResult } from "../api";
import type { SaveResult } from "../attempts";
import type { Batch } from "../conversation/outbox";
import { Diagnosis } from "../diagnosis/Diagnosis";
import type { GrammarQueue } from "../grammar/queue";
import type { ModelVoice } from "../practice/model-voice";
import type { Scorer } from "../scoring/scorer";
import { day, strings } from "../strings";
import { createAuditQueue, loadAudit, loadAudits, makeReport, startAudit } from "./api";
import { AuditProblem } from "./AuditProblem";
import { ExternalTests } from "./ExternalTests";
import { Judgements, Level } from "./Level";
import { Probe, ProbeReview } from "./Probe";
import { Report } from "./Report";
import { SpeakingTask } from "./SpeakingTask";
import { Writing, WritingReview } from "./Writing";

type Task = { kind: "diagnosis" } | { kind: "speaking"; task: SpeakingTaskKind } | { kind: "probe"; skill: ProbeSkill } | { kind: "writing" };

/**
 * A Skills Audit: its three parts with what is done, one task at a time, and
 * the report. Every task is stored by the server when it ends, so the audit can
 * be left and taken up again within its week.
 */
export function AuditScreen(props: {
  apiUrl: string;
  signIn: string;
  scorer: Scorer;
  voice: ModelVoice;
  save: (batch: Batch) => Promise<SaveResult>;
  analyse: GrammarQueue["add"];
  /** Told whether a task is open: only then the time counts for the streak. */
  onTask: (open: boolean) => void;
  onBack: () => void;
}) {
  const { apiUrl, signIn, scorer, voice, save, analyse, onTask, onBack } = props;
  const t = strings.audit;
  const [audits, setAudits] = useState<ApiResult<AuditsResponse> | "loading">("loading");
  const [load, setLoad] = useState(0);
  const [audit, setAudit] = useState<AuditView | null>(null);
  const [task, setTask] = useState<Task | null>(null);
  const [busy, setBusy] = useState<"starting" | "report" | null>(null);
  const [problem, setProblem] = useState<{ problem: ApiProblem; text: string; retry: () => void } | null>(null);
  const [waiting, setWaiting] = useState(0);
  const live = useRef(true);
  const queue = useMemo(() => createAuditQueue(apiUrl, { onChange: (n) => live.current && setWaiting(n) }), [apiUrl]);

  useEffect(() => () => void (live.current = false), []);
  useEffect(() => onTask(task !== null), [task]);
  useEffect(() => {
    let current = true;
    setAudits("loading");
    void (async () => {
      // Talks recorded last time come first, so that the audit shows their scores.
      await queue.flush();
      const result = await loadAudits(apiUrl);
      // Without an audit in progress the last report is what there is to see.
      const shown = result.kind !== "ok" ? null : (result.body.current ?? (result.body.last ? await loadAudit(apiUrl, result.body.last.id) : null));
      if (!current) return;
      setWaiting(queue.waiting());
      setAudit(shown && "kind" in shown ? (shown.kind === "ok" ? shown.body : null) : shown);
      setAudits(result);
    })();
    return () => {
      current = false;
    };
  }, [apiUrl, queue, load]);

  async function run(what: "starting" | "report", request: () => Promise<ApiResult<AuditView>>, text: string) {
    setBusy(what);
    setProblem(null);
    const result = await request();
    if (!live.current) return;
    setBusy(null);
    if (result.kind === "ok") {
      setAudit(result.body);
      if (what === "report") setLoad((n) => n + 1);
    } else setProblem({ problem: result, text, retry: () => void run(what, request, text) });
  }

  const close = () => {
    voice.stop();
    setTask(null);
  };
  const start = () => void run("starting", () => startAudit(apiUrl), t.startFailed);

  if (audit && task?.kind === "diagnosis") {
    const back = () => {
      close();
      setLoad((n) => n + 1);
    };
    return <Diagnosis allWords apiUrl={apiUrl} signIn={signIn} scorer={scorer} analyse={analyse} onDone={back} onPause={back} />;
  }
  if (audit && task?.kind === "speaking") {
    return (
      <SpeakingTask
        auditId={audit.id}
        task={audit.tasks.speaking.find((s) => s.kind === task.task)!}
        {...{ apiUrl, signIn, scorer, voice, save, analyse, queue }}
        onScored={setAudit}
        onDone={close}
      />
    );
  }
  if (audit && task?.kind === "probe") return <Probe key={task.skill} audit={audit} skill={task.skill} {...{ apiUrl, signIn, voice }} onChange={setAudit} onDone={close} />;
  if (audit && task?.kind === "writing") return <Writing audit={audit} {...{ apiUrl, signIn, analyse }} onChange={setAudit} onDone={close} />;

  const body = audits !== "loading" && audits.kind === "ok" ? audits.body : null;
  const open = audit !== null && !audit.expired && !audit.report;
  const allDone = audit !== null && AUDIT_PARTS.every((p) => audit.parts[p].done);
  /** The report is stored, but its Targets are not in the queue yet: the audit is still the current one. */
  const unapplied = audit !== null && audit.report !== null && body?.current?.id === audit.id && body.current.report !== null;
  return (
    <>
      <section class="card">
        <div class="diagnosis-head">
          <h2>{t.title}</h2>
          <button type="button" onClick={onBack}>{strings.settings.back}</button>
        </div>
        {audits === "loading" ? (
          <p aria-busy="true">{t.loading}</p>
        ) : !body ? (
          <AuditProblem problem={audits as ApiProblem} signIn={signIn} retry={() => setLoad((n) => n + 1)} text={t.loadFailed} />
        ) : open ? (
          <p class="muted small">{t.intro(day(audit.expiresAt.slice(0, 10)))}</p>
        ) : (
          <>
            {audit?.expired && <p class="notice">{t.expired}</p>}
            {(!audit || audit.expired || body.next.due) && !unapplied && (
              <>
                <p>{t.about}</p>
                <div class="actions">
                  <button type="button" class="primary" disabled={busy !== null} onClick={start}>{busy ? t.starting : t.start}</button>
                </div>
              </>
            )}
          </>
        )}
        {waiting > 0 && (
          <div class="problem notice" role="status">
            <p>{t.waiting(waiting)}</p>
            <div class="actions"><button type="button" onClick={() => setLoad((n) => n + 1)}>{strings.retry}</button></div>
          </div>
        )}
        {problem && <AuditProblem {...problem} signIn={signIn} />}
      </section>

      {audit && open && body && (
        <>
          <Part part="A" audit={audit}>
            <Row title={strings.progress.diagnosis} done={audit.diagnosisDone} hint={t.diagnosisHint} open={() => setTask({ kind: "diagnosis" })} />
            {SPEAKING_TASKS.map((kind) => {
              const result = audit.speaking[kind];
              return (
                <Row key={kind} title={t.speakingTasks[kind]} done={result !== null} hint={audit.tasks.speaking.find((s) => s.kind === kind)!.title} open={() => setTask({ kind: "speaking", task: kind })}>
                  {result && <Judgements criteria={result.criteria} />}
                </Row>
              );
            })}
          </Part>
          {(["B", "C"] as const).map((part) => (
            <Part key={part} part={part} audit={audit}>
              {PROBE_SKILLS.filter((s) => PROBE_PART[s] === part).map((skill) => {
                const probe = audit.probes[skill];
                return (
                  <Row
                    key={skill}
                    title={t.skills[skill]}
                    done={probe.done}
                    started={probe.stages.length > 0}
                    hint={t.probeHints[skill]}
                    level={probe.estimate}
                    open={audit.parts[part].open ? () => setTask({ kind: "probe", skill }) : null}
                  >
                    {probe.done && <ProbeReview probe={probe} />}
                  </Row>
                );
              })}
              {part === "C" && (
                <Row title={t.skills.writing} done={audit.writing !== null} hint={audit.tasks.writing.title} open={audit.parts.C.open ? () => setTask({ kind: "writing" }) : null}>
                  {audit.writing && <WritingReview result={audit.writing} />}
                </Row>
              )}
            </Part>
          ))}
          {allDone && (
            <section class="card start-card">
              <h2>{t.reportTitle}</h2>
              <p>{t.reportReady}</p>
              {busy === "report" && <p aria-busy="true">{t.reportWorking}</p>}
              <div class="actions">
                <button type="button" class="primary" disabled={busy !== null} onClick={() => void run("report", () => makeReport(apiUrl, audit.id), t.reportFailed)}>{t.makeReport}</button>
              </div>
            </section>
          )}
        </>
      )}
      {audit?.report && body && (
        <>
          {unapplied && (
            <section class="card problem">
              <p>{t.notApplied}</p>
              <div class="actions">
                <button type="button" class="primary" disabled={busy !== null} onClick={() => void run("report", () => makeReport(apiUrl, audit.id), t.reportFailed)}>{t.apply}</button>
              </div>
            </section>
          )}
          <Report report={audit.report} apiUrl={apiUrl} signIn={signIn} />
        </>
      )}
      {body && <ExternalTests external={body.external} efSetDue={body.efSetDue} apiUrl={apiUrl} signIn={signIn} onChange={(changed) => setAudits({ kind: "ok", body: { ...body, ...changed } })} />}
    </>
  );
}

function Part({ part, audit, children }: { part: "A" | "B" | "C"; audit: AuditView; children: ComponentChildren }) {
  const t = strings.audit;
  const { done, open } = audit.parts[part];
  return (
    <section class="card">
      <h2>{t.parts[part]} {done && <span class="badge good">{t.done}</span>}</h2>
      <p class="muted small">{open || done ? t.partHints[part] : t.locked}</p>
      <ul class="audit-tasks">{children}</ul>
    </section>
  );
}

/** One task: a button until it is done, then its result to unfold. `open` is null while the part is closed. */
function Row(props: { title: string; hint: string; done: boolean; started?: boolean; level?: AuditView["probes"]["listening"]["estimate"]; open: (() => void) | null; children?: ComponentChildren }) {
  const { title, hint, done, started = false, level, open, children } = props;
  const t = strings.audit;
  return (
    <li>
      <div class="audit-task">
        <span>
          {done && <span class="mark good" aria-hidden="true">✓ </span>}
          <strong>{title}</strong>
          <span class="muted small plan-detail">{hint}</span>
        </span>
        {done ? level !== undefined ? <Level estimate={level} /> : <span class="muted small">{t.done}</span> : <button type="button" disabled={!open} onClick={() => open?.()}>{started ? t.resumeTask : t.startTask}</button>}
      </div>
      {done && children && (
        <details class="rule">
          <summary>{t.details}</summary>
          {children}
        </details>
      )}
    </li>
  );
}

