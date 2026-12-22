import { RANGE_PACE } from "@pronunciation-trainer/core";
import type { ModelVoice } from "../practice/model-voice";
import { strings } from "../strings";
import { setPace, swapItem, takeExtra } from "./api";
import { FocusItemInfo } from "./FocusItemInfo";
import type { LearnerRangeState } from "./use-range";

/** The Focus Items conversations carry now, with a way to swap one and to set the Range Pace. */
export function FocusPanel({ apiUrl, state, voice }: { apiUrl: string; state: LearnerRangeState; voice: ModelVoice }) {
  const t = strings.focus;
  const { range, busy, changeFailed, change } = state;
  return (
    <section class="card focus">
      <h2>{t.title}</h2>
      {range === "loading" ? (
        <p class="muted small" aria-busy="true">{t.loading}</p>
      ) : range === "failed" ? (
        <p class="muted small" role="status">{t.failed}</p>
      ) : (
        <>
          <p class="muted small">{t.intro}</p>
          {range.focus.map(({ item, isNew }) => (
            <details key={item.code} class="area">
              <summary>
                <span lang="en">{item.title}</span> {isNew && <span class="badge">{t.isNew}</span>}
              </summary>
              <FocusItemInfo item={item} voice={voice} />
              <div class="actions">
                <button type="button" disabled={busy} onClick={() => void change(swapItem(apiUrl, item.code))}>{t.swap}</button>
              </div>
            </details>
          ))}
          <div class="pace" role="group" aria-label={t.paceLabel}>
            <span>{t.pace}</span>
            <button type="button" aria-label={t.fewer} disabled={busy || range.pace <= RANGE_PACE.min} onClick={() => void change(setPace(apiUrl, range.pace - 1))}>−</button>
            <strong aria-live="polite">{range.pace}</strong>
            <button type="button" aria-label={t.more} disabled={busy || range.pace >= RANGE_PACE.max} onClick={() => void change(setPace(apiUrl, range.pace + 1))}>+</button>
          </div>
          <div class="actions">
            <button type="button" disabled={busy || !range.canTakeExtra} onClick={() => void change(takeExtra(apiUrl))}>{t.extra}</button>
          </div>
          {changeFailed && <p class="small" role="alert">{t.changeFailed}</p>}
        </>
      )}
    </section>
  );
}
