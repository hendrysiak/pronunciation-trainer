import { useState } from "preact/hooks";
import { saveKeepRecordings, type SettingsResult } from "./settings";
import { strings } from "./strings";

/** The Learner's settings: for now, whether the two rating recordings are kept. */
export function SettingsView(props: {
  /** From the state the home screen loaded. */
  keepRecordings: boolean;
  apiUrl: string;
  signIn: string;
  onBack: () => void;
}) {
  const { keepRecordings, apiUrl, signIn, onBack } = props;
  const s = strings.settings;
  const [keep, setKeep] = useState(keepRecordings);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Exclude<SettingsResult, { kind: "saved" }> | null>(null);

  async function save(value: boolean) {
    setBusy(true);
    setProblem(null);
    const r = await saveKeepRecordings(apiUrl, value);
    setBusy(false);
    if (r.kind !== "saved") return setProblem(r);
    setAsking(false);
    setKeep(r.settings.keepRecordings);
  }

  return (
    <section class="card">
      <div class="diagnosis-head">
        <h2>{s.title}</h2>
        <button type="button" disabled={busy} onClick={onBack}>{s.back}</button>
      </div>
      <h3>{s.recordingsTitle}</h3>
      <p class="small">{s.recordingsBody}</p>
      <p>{keep ? s.on : s.off}</p>
      {asking && <p role="alert">{s.optOutConfirm}</p>}
      <div class="actions">
        {!keep ? (
          <button type="button" disabled={busy} onClick={() => void save(true)}>{busy ? s.saving : s.optIn}</button>
        ) : asking ? (
          <>
            <button type="button" class="primary" disabled={busy} onClick={() => void save(false)}>{busy ? s.saving : s.optOutYes}</button>
            <button type="button" disabled={busy} onClick={() => setAsking(false)}>{strings.cancel}</button>
          </>
        ) : (
          <button type="button" onClick={() => setAsking(true)}>{s.optOut}</button>
        )}
      </div>
      {problem && (
        <div class="problem notice" role="alert">
          <p>{problem.kind === "error" ? s.failure.server(problem.status) : s.failure[problem.kind]}</p>
          {problem.kind === "signed-out" && <div class="actions"><a class="button" href={signIn}>{strings.signIn}</a></div>}
        </div>
      )}
    </section>
  );
}
