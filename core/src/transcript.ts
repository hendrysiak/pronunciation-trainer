// What the Learner said or wrote, as sent to Claude for an analysis, and the
// check that what Claude quotes from it was really said.
import { CONVERSATION_LIMITS, type Turn } from "./conversation";
import { InvalidSubmission } from "./records";

/** Reads the lines of a text to analyse: at least one is the Learner's. Throws InvalidSubmission. */
export function parseLines(value: unknown): Turn[] {
  if (!Array.isArray(value) || value.length > CONVERSATION_LIMITS.utterances * 2 + 1) throw new InvalidSubmission("lines", "is not a list, or is too long");
  const lines = value.map((line, i): Turn => {
    const { speaker, text } = readFields(line, `lines[${i}]`, ["speaker", "text"]);
    if (speaker !== "partner" && speaker !== "learner") throw new InvalidSubmission(`lines[${i}].speaker`, "must be partner or learner");
    if (typeof text !== "string" || text.trim() === "" || text.length > CONVERSATION_LIMITS.learnerText) {
      throw new InvalidSubmission(`lines[${i}].text`, `must be text of at most ${CONVERSATION_LIMITS.learnerText} characters`);
    }
    return { speaker, text };
  });
  if (!lines.some((l) => l.speaker === "learner")) throw new InvalidSubmission("lines", "hold nothing the learner said");
  return lines;
}

/** An id the app chose for a record. Throws InvalidSubmission. */
export function parseRecordId(value: unknown): string {
  if (typeof value !== "string" || !/^[a-z0-9][a-z0-9-]{7,63}$/.test(value)) throw new InvalidSubmission("id", "must be 8–64 lowercase letters, digits or dashes");
  return value;
}

/** The fields of an object that has no others. Throws InvalidSubmission. */
export function readFields(value: unknown, path: string, known: readonly string[]): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new InvalidSubmission(path, "must be an object");
  for (const key of Object.keys(value)) if (!known.includes(key)) throw new InvalidSubmission(`${path}.${key}`, "is not a known field");
  return value as Record<string, unknown>;
}

/** Only the words, lower case, one space around each, so a quote can be found whatever its punctuation. */
export function plainWords(text: string): string {
  return ` ${text.replace(/[’‘`´]/g, "'").toLowerCase().replace(/[^\p{L}\p{N}']+/gu, " ").trim()} `;
}

/** Everything the Learner said, as plain words, a line each: one text to search, in which a quote never spans two lines. */
export function learnerWords(lines: readonly Turn[]): string {
  return lines.filter((l) => l.speaker === "learner").map((l) => plainWords(l.text)).join("\n");
}
