import { AUDIT_SKILLS, type AuditsResponse } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import type { ApiResult } from "../api";
import { day, strings } from "../strings";
import { loadAudits } from "./api";
import { AuditProblem } from "./AuditProblem";
import { Level } from "./Level";

/** The CEFR levels of the last Skills Audit, and the way into the next one. */
export function LevelsCard({ apiUrl, signIn, open }: { apiUrl: string; signIn: string; open: (() => void) | null }) {
  const t = strings.audit;
  const [audits, setAudits] = useState<ApiResult<AuditsResponse> | "loading">("loading");
  const [load, setLoad] = useState(0);
  useEffect(() => {
    let live = true;
    setAudits("loading");
    void loadAudits(apiUrl).then((r) => live && setAudits(r));
    return () => {
      live = false;
    };
  }, [apiUrl, load]);

  const body = audits !== "loading" && audits.kind === "ok" ? audits.body : null;
  const { current = null, last = null, next = null } = body ?? {};
  return (
    <section class="card">
      <h2>{strings.progress.levelsTitle}</h2>
      {audits === "loading" ? (
        <p aria-busy="true">{t.loading}</p>
      ) : audits.kind !== "ok" ? (
        <AuditProblem problem={audits} signIn={signIn} retry={() => setLoad(load + 1)} text={t.loadFailed} />
      ) : (
        <>
          {last?.levels ? (
            <>
              <p class="muted small">{t.from(day(last.completedAt!.slice(0, 10)))}</p>
              <ul class="due-list">
                {AUDIT_SKILLS.map((skill) => (
                  <li key={skill}>
                    <span>{t.skills[skill]}</span>
                    <Level estimate={last.levels![skill]} />
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p class="notice">{t.none}</p>
          )}
          {current && !current.expired ? <p>{t.inProgress(day(current.expiresAt.slice(0, 10)))}</p> : next && last && <p>{next.due ? t.due : t.dueOn(day(next.dueOn))}</p>}
          <div class="actions">
            <button type="button" class={!last || current || next?.due ? "primary" : ""} disabled={!open} onClick={() => open?.()}>
              {current && !current.expired ? t.goOn : last && !next?.due ? t.openReport : t.start}
            </button>
          </div>
        </>
      )}
    </section>
  );
}
