import { AUDIT_SKILLS, type AuditReport, type Drop, type ReportPick, type ThresholdProposal } from "@pronunciation-trainer/core";
import { useState } from "preact/hooks";
import type { ApiProblem } from "../api";
import { day, strings } from "../strings";
import { setThreshold } from "./api";
import { AuditProblem } from "./AuditProblem";
import { Level } from "./Level";

const percent = (rate: number) => `${Math.round(100 * rate)}%`;

/** The report of a finished audit: the levels and numbers the app counted, with what Claude wrote about them. */
export function Report({ report, apiUrl, signIn }: { report: AuditReport; apiUrl: string; signIn: string }) {
  const t = strings.audit;
  const r = t.report;
  const { text, levels, phonology, effectiveness: e, reading } = report;
  return (
    <>
      <section class="card">
        <h2>{t.reportTitle}</h2>
        <p class="muted small">{t.from(day(report.at.slice(0, 10)))}</p>
        <p lang="pl">{text.summary}</p>
      </section>

      <section class="card">
        <h2>{r.skills}</h2>
        <ul class="judgements">
          {AUDIT_SKILLS.map((skill) => (
            <li key={skill}>
              <p class="report-skill"><strong>{t.skills[skill]}</strong> <Level estimate={levels[skill]} /></p>
              <p lang="pl">{text.skills[skill].comment}</p>
              <p class="tip small" lang="pl">{text.skills[skill].suggestion}</p>
            </li>
          ))}
        </ul>
        <p class="muted small">{r.confidenceNote}</p>
      </section>

      <section class="card">
        <h2>{r.phonology}</h2>
        <ul class="due-list">
          {(["overall", "articulation", "prosody"] as const).map((scale) => (
            <li key={scale}>
              <span>{r.scales[scale]} {scale === "prosody" && <span class="badge">{strings.indicativeBadge}</span>}</span>
              <Level estimate={phonology[scale]} />
            </li>
          ))}
        </ul>
        <p lang="pl">{text.phonology}</p>
      </section>

      <section class="card">
        <h2>{r.effectiveness}</h2>
        <p class={e.verdict === "met" ? "notice good" : "notice"}><strong>{r.verdicts[e.verdict]}</strong></p>
        {e.stage && (
          <ul class="due-list">
            <DropRow label={r.fresh} drop={e.fresh} />
            <DropRow label={r.freeSpeech} drop={e.freeSpeech} />
            <DropRow label={strings.trend.whisper} drop={e.whisper} />
          </ul>
        )}
        <p lang="pl">{text.effectiveness}</p>
      </section>

      <section class="card">
        <h2>{r.targets}</h2>
        <p class="muted small">{r.targetsIntro}</p>
        <Picks title={r.pronunciation} picks={text.targets} />
        <Picks title={r.grammar} picks={text.grammarTargets} />
      </section>

      {text.thresholds.length > 0 && (
        <section class="card">
          <h2>{r.thresholds}</h2>
          <p class="muted small">{r.thresholdsIntro}</p>
          <ul class="judgements">
            {text.thresholds.map((p) => <Threshold key={p.code} proposal={p} apiUrl={apiUrl} signIn={signIn} />)}
          </ul>
        </section>
      )}

      <section class="card">
        <h2>{r.profiles}</h2>
        <Items title={strings.profileTitle} items={report.errorProfile} />
        <Items title={r.grammarProfile} items={report.grammarProfile} />
        {reading && (
          <>
            <h3>{strings.nav.reading} <span class="badge">{strings.indicativeBadge}</span></h3>
            <p class="small">{r.read(Math.round(reading.total.seconds / 60), reading.total.words)}</p>
            {reading.checks.total > 0 && <p class="small">{r.checks(reading.checks.correct, reading.checks.total)}</p>}
          </>
        )}
      </section>
    </>
  );
}

function DropRow({ label, drop }: { label: string; drop: Drop | null }) {
  return (
    <li>
      <span>{label}</span>
      <strong>{drop ? `${percent(drop.before)} → ${percent(drop.now)}` : strings.trend.noData}</strong>
    </li>
  );
}

function Picks({ title, picks }: { title: string; picks: ReportPick[] }) {
  if (picks.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul class="judgements">
        {picks.map((p) => (
          <li key={p.code}>
            <p><strong>{p.title}</strong></p>
            <p lang="pl">{p.reason}</p>
          </li>
        ))}
      </ul>
    </>
  );
}

function Items({ title, items }: { title: string; items: AuditReport["errorProfile"] }) {
  return (
    <>
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p class="muted small">{strings.audit.report.noErrors}</p>
      ) : (
        <ul class="due-list">
          {items.map((i) => (
            <li key={i.code}>
              <span>{i.title}</span>
              <span class="muted">{strings.frequency(i.errors, i.opportunities)}</span>
              {i.example && <span class="small" lang="en">{i.example}</span>}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

/** A proposal the Learner can take over; nothing changes until they do. */
function Threshold({ proposal, apiUrl, signIn }: { proposal: ThresholdProposal; apiUrl: string; signIn: string }) {
  const r = strings.audit.report;
  const { code, title, reason, from, to } = proposal;
  const [state, setState] = useState<"idle" | "saving" | "saved" | ApiProblem>("idle");
  async function use() {
    setState("saving");
    const result = await setThreshold(apiUrl, code, to);
    setState(result.kind === "ok" ? "saved" : result);
  }
  return (
    <li>
      <p><strong>{title}</strong>: {r.threshold(from, to)}</p>
      <p lang="pl">{reason}</p>
      {typeof state === "object" && <AuditProblem problem={state} signIn={signIn} text={r.thresholdFailed} />}
      {state === "saved" ? (
        <p class="verdict good">{r.thresholdSaved}</p>
      ) : (
        <div class="actions"><button type="button" disabled={state === "saving"} onClick={() => void use()}>{state === "saving" ? strings.settings.saving : r.useThreshold(to)}</button></div>
      )}
    </li>
  );
}
