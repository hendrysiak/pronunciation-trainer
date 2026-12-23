// The Llm adapter: Claude through the Anthropic API. Every call asks for JSON
// that follows a schema, so the caller validates data, not prose.
import Anthropic from "@anthropic-ai/sdk";
import type { ClaudePurpose } from "@pronunciation-trainer/core";
import type { ClaudeUsage } from "./claude-spend";

export interface JsonRequest {
  /** What the answer is for, so its cost is counted under it. */
  purpose: ClaudePurpose;
  model: string;
  system: string;
  prompt: string;
  /** JSON schema of the answer (structured outputs). */
  schema: Record<string, unknown>;
  maxTokens: number;
  /** `medium` for a judgement worth thinking about; `low` unless given. */
  effort?: "low" | "medium";
  /** Stops waiting (and retrying) when it fires; the call then fails as unavailable. */
  signal?: AbortSignal;
}

export interface Llm {
  /** The parsed JSON answer. Throws LlmError when there is none to use. */
  json(request: JsonRequest): Promise<unknown>;
}

/** No usable answer: the API failed, refused, or the output did not match the schema. */
export class LlmError extends Error {
  constructor(readonly reason: "unavailable" | "refused" | "unusable", details: string) {
    super(`${reason}: ${details}`);
    this.name = "LlmError";
  }
}

export interface AnthropicLlmOptions {
  apiKey: string;
  /** Told about every answer as soon as it arrives, also one that turns out unusable. */
  onUsage?: (usage: ClaudeUsage) => void;
  fetchFn?: typeof fetch;
}

export function createAnthropicLlm({ apiKey, onUsage, fetchFn }: AnthropicLlmOptions): Llm {
  // The SDK retries rate limits and server errors itself.
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2, ...(fetchFn ? { fetch: fetchFn } : {}) });
  return {
    async json({ purpose, model, system, prompt, schema, maxTokens, effort = "low", signal }) {
      let response;
      try {
        response = await client.messages.create({
          model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: prompt }],
          // Most are short, checked texts: low effort keeps them fast and cheap; the core rejects a bad one.
          output_config: { effort, format: { type: "json_schema", schema } },
        }, signal ? { signal } : {});
      } catch (error) {
        if (error instanceof Anthropic.APIError) throw new LlmError("unavailable", `${error.status ?? "?"} ${error.message}`);
        throw new LlmError("unavailable", String(error));
      }
      const { input_tokens, cache_creation_input_tokens, cache_read_input_tokens, output_tokens } = response.usage;
      onUsage?.({
        purpose,
        model,
        tokens: { input: input_tokens, cacheWrite: cache_creation_input_tokens ?? 0, cacheRead: cache_read_input_tokens ?? 0, output: output_tokens },
      });
      if (response.stop_reason === "refusal") throw new LlmError("refused", response.stop_details?.category ?? "no category");
      if (response.stop_reason !== "end_turn") throw new LlmError("unusable", `stop reason ${response.stop_reason}`);
      const text = response.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
      try {
        return JSON.parse(text) as unknown;
      } catch {
        throw new LlmError("unusable", "the answer is not JSON");
      }
    },
  };
}
