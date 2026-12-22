import { describe, expect, it } from "vitest";
import type { SaveResult } from "../src/attempts";
import { createOutbox, type OutboxStatus } from "../src/conversation/outbox";

const saved: SaveResult = { kind: "saved", azureUsage: null };
const batch = (batchId: string) => ({ batchId, attempts: [] });
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup(answers: SaveResult[]) {
  const sent: string[] = [];
  let status: OutboxStatus = { waiting: 0, sending: false, lost: 0 };
  let inFlight = 0;
  const outbox = createOutbox(
    async ({ batchId }) => {
      expect(++inFlight).toBe(1);
      sent.push(batchId);
      await settle();
      inFlight--;
      return answers.shift() ?? saved;
    },
    (s) => (status = s),
  );
  return { outbox, sent, status: () => status };
}

describe("createOutbox", () => {
  it("sends one batch at a time, in order", async () => {
    const { outbox, sent, status } = setup([]);
    outbox.add(batch("a"));
    outbox.add(batch("b"));
    expect(status()).toEqual({ waiting: 2, sending: true, lost: 0 });
    await settle();
    await settle();
    await settle();
    expect(sent).toEqual(["a", "b"]);
    expect(status()).toEqual({ waiting: 0, sending: false, lost: 0 });
  });

  it("keeps a batch that failed and sends it again first", async () => {
    const { outbox, sent, status } = setup([{ kind: "unreachable" }]);
    outbox.add(batch("a"));
    await settle();
    await settle();
    expect(status()).toEqual({ waiting: 1, sending: false, lost: 0 });
    outbox.add(batch("b"));
    await outbox.flush();
    await new Promise((r) => setTimeout(r, 20));
    expect(sent).toEqual(["a", "a", "b"]);
    expect(status().waiting).toBe(0);
  });

  it("drops a batch the server refuses, so the next ones get through", async () => {
    const { outbox, sent, status } = setup([{ kind: "error", status: 400, error: "invalid_attempts" }]);
    outbox.add(batch("a"));
    outbox.add(batch("b"));
    await new Promise((r) => setTimeout(r, 20));
    expect(sent).toEqual(["a", "b"]);
    expect(status()).toEqual({ waiting: 0, sending: false, lost: 1 });
  });
});
