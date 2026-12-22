import { strings } from "../strings";
import type { OutboxStatus } from "./outbox";

/** Says so while recordings are still on their way, or could not be saved. */
export function SavingNote({ status, retry }: { status: OutboxStatus; retry: () => void }) {
  const t = strings.talk;
  return (
    <>
      {status.lost > 0 && <p class="small">{t.lost(status.lost)}</p>}
      {status.waiting > 0 &&
        (status.sending ? (
          <p class="muted small" aria-busy="true">{t.saving}</p>
        ) : (
          <div class="problem notice" role="alert">
            <p>{t.unsaved(status.waiting)}</p>
            <div class="actions">
              <button type="button" onClick={retry}>{strings.save.retry}</button>
            </div>
          </div>
        ))}
    </>
  );
}
