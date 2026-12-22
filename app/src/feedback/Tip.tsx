import { recordingLinks, soundToFix, type AttemptSubmission, type CatalogueItem, type TipRecord } from "@pronunciation-trainer/core";
import { useEffect, useState } from "preact/hooks";
import type { ApiResult } from "../api";
import { strings } from "../strings";
import { requestFeedback } from "./api";

/**
 * Feedback on one scored recording: Claude's short tip in Polish on its
 * weakest sound, and links to the word in real recordings. Shows nothing when
 * no sound needs fixing, so good recordings cost no request.
 */
export function Tip(props: { apiUrl: string; item: CatalogueItem | null; submission: AttemptSubmission }) {
  const { apiUrl, item, submission } = props;
  const t = strings.tip;
  const sound = soundToFix([submission.attempt], item);
  const [result, setResult] = useState<ApiResult<TipRecord> | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    if (!sound) return;
    let live = true;
    setResult(null);
    void requestFeedback(apiUrl, { scope: "recording", code: item?.code ?? null, attempts: [submission] }).then((r) => live && setResult(r));
    return () => {
      live = false;
    };
  }, [submission, tries]);

  if (!sound) return null;
  const links = recordingLinks(sound.word);
  return (
    <div class="tip">
      {result === null ? (
        <p class="muted small" aria-busy="true">{t.loading}</p>
      ) : result.kind === "ok" ? (
        <p lang="pl">{result.body.tip}</p>
      ) : (
        <p class="muted small">
          {result.kind === "error" && result.error === "daily_limit" ? t.dailyLimit : t.failed}{" "}
          {!(result.kind === "error" && result.error === "daily_limit") && (
            <button type="button" class="link" onClick={() => setTries((n) => n + 1)}>{strings.retry}</button>
          )}
        </p>
      )}
      <p class="small">
        {t.hearIt} <strong lang="en">{sound.word}</strong>:{" "}
        <a href={links.youGlish} target="_blank" rel="noopener noreferrer">{t.youGlish}</a>{" · "}
        <a href={links.playPhrase} target="_blank" rel="noopener noreferrer">{t.playPhrase}</a>
      </p>
    </div>
  );
}
