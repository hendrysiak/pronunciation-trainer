// The Llm adapter: Claude through the Anthropic API. Every call asks for JSON
// that follows a schema, so the caller validates data, not prose.
import Anthropic from "@anthropic-ai/sdk";

export interface JsonRequest {
  model: string;
  system: string;
  prompt: string;
  /** JSON schema of the answer (structured outputs). */
  schema: Record<string, unknown>;
  maxTokens: number;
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

export function createAnthropicLlm(apiKey: string): Llm {
  // The SDK retries rate limits and server errors itself.
  const client = new Anthropic({ apiKey, timeout: 60_000, maxRetries: 2 });
  return {
    async json({ model, system, prompt, schema, maxTokens, signal }) {
      let response;
      try {
        response = await client.messages.create({
          model,
          max_tokens: maxTokens,
          system,
          messages: [{ role: "user", content: prompt }],
          // Short, checked texts: low effort keeps them fast and cheap; the core rejects a bad one.
          output_config: { effort: "low", format: { type: "json_schema", schema } },
        }, signal ? { signal } : {});
      } catch (error) {
        if (error instanceof Anthropic.APIError) throw new LlmError("unavailable", `${error.status ?? "?"} ${error.message}`);
        throw new LlmError("unavailable", String(error));
      }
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
