import type { ApiProblem } from "../api";
import { strings } from "../strings";

/** What failed, why, and another try unless it would fail the same way. */
export function AuditProblem({ problem, signIn, retry, text }: { problem: ApiProblem; signIn: string; retry?: () => void; text: string }) {
  const f = strings.audit.failure;
  const known = problem.kind === "error" && problem.error !== null && Object.hasOwn(f.known, problem.error) ? f.known[problem.error as keyof typeof f.known] : null;
  const final = problem.kind === "error" && (problem.error === "daily_limit" || problem.error === "llm_not_configured");
  return (
    <div class="problem notice" role="alert">
      <p>{text} {problem.kind !== "error" ? f[problem.kind] : (known ?? f.server(problem.status))}</p>
      <div class="actions">
        {problem.kind === "signed-out" && <a class="button" href={signIn} target="_blank" rel="noopener">{strings.signIn}</a>}
        {!final && retry && <button type="button" onClick={retry}>{strings.retry}</button>}
      </div>
    </div>
  );
}
