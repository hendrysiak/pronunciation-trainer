// Counts what Claude costs, in a Durable Object: a conversation asks Claude
// every few seconds, far too often for a commit to the data repo each time.
// It holds only amounts, no text.
import { DurableObject } from "cloudflare:workers";
import { claudeCost, claudeSpend, dayOf, monthOf, type ClaudePurpose, type ClaudeSpend, type ClaudeTokens, type PurposeSpend } from "@pronunciation-trainer/core";

/** One answer from Claude, billed whether or not it could be used. */
export interface ClaudeUsage {
  purpose: ClaudePurpose;
  model: string;
  tokens: ClaudeTokens;
}

export interface SpendMeter {
  add(usage: ClaudeUsage): Promise<void>;
  /** This month's spend. */
  read(): Promise<ClaudeSpend>;
}

/** The Durable Object with the spend per month and purpose. Only one instance is used. */
export class ClaudeSpendCounter extends DurableObject {
  async add(day: string, purpose: ClaudePurpose, usd: number): Promise<void> {
    const storage = this.ctx.storage;
    const key = `spend:${day.slice(0, 7)}:${purpose}`;
    const before = (await storage.get<PurposeSpend>(key)) ?? { calls: 0, usd: 0 };
    await storage.put(key, { calls: before.calls + 1, usd: before.usd + usd });
    if ((await storage.get<string>("since")) === undefined) await storage.put("since", day);
  }

  async read(month: string): Promise<{ stored: Partial<Record<ClaudePurpose, PurposeSpend>>; since: string | null }> {
    const prefix = `spend:${month}:`;
    const found = await this.ctx.storage.list<PurposeSpend>({ prefix });
    return {
      stored: Object.fromEntries([...found].map(([key, spend]) => [key.slice(prefix.length), spend])),
      since: (await this.ctx.storage.get<string>("since")) ?? null,
    };
  }
}

export function createDurableSpendMeter(
  namespace: DurableObjectNamespace<ClaudeSpendCounter>,
  now: () => Date = () => new Date(),
): SpendMeter {
  const stub = namespace.get(namespace.idFromName("owner"));
  return {
    async add({ purpose, model, tokens }) {
      const usd = claudeCost(model, tokens);
      if (usd === null) throw new Error(`no price for ${model}`);
      await stub.add(dayOf(now()), purpose, usd);
    },
    async read() {
      const at = now();
      const { stored, since } = await stub.read(monthOf(at));
      return claudeSpend(at, stored, since);
    },
  };
}
