import type { AttemptSubmission } from "@pronunciation-trainer/core";
import type { SaveResult } from "../attempts";

export interface Batch {
  batchId: string;
  attempts: AttemptSubmission[];
}

export interface OutboxStatus {
  /** Batches not stored yet. */
  waiting: number;
  /** A batch is on its way now. */
  sending: boolean;
  /** Batches the server refused for good. */
  lost: number;
}

/**
 * Saves a conversation's recordings in the background, one batch at a time and
 * in order, so talking never waits for the data repo and two writes never
 * collide. After a failure the rest wait for the next `add` or `flush`; a batch
 * sent twice is stored once, because the server knows its id.
 */
export function createOutbox(send: (batch: Batch) => Promise<SaveResult>, onChange: (status: OutboxStatus) => void) {
  const queue: Batch[] = [];
  let sending = false;
  let lost = 0;
  const changed = () => onChange({ waiting: queue.length, sending, lost });

  async function flush(): Promise<void> {
    if (sending) return;
    sending = true;
    changed();
    while (queue.length > 0) {
      const result = await send(queue[0]!).catch((): SaveResult => ({ kind: "unreachable" }));
      // Refused as invalid: sending it again cannot work, and it must not hold up the others.
      const refused = result.kind === "error" && (result.status === 400 || result.status === 413);
      if (result.kind !== "saved" && !refused) break;
      if (refused) lost++;
      queue.shift();
      changed();
    }
    sending = false;
    changed();
  }

  return {
    add(batch: Batch) {
      queue.push(batch);
      changed();
      void flush();
    },
    flush,
  };
}
