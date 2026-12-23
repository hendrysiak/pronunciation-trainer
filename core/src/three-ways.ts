// Three Ways: one message said to a friend, a colleague and a client. Claude
// comments on the tone of each and nothing else, so there is no score here and
// nothing that a profile could use.
import { AUDIENCES, type Audience, type Situation, type Situations } from "./content/speaking";
import { InvalidSubmission } from "./records";
import type { SpeakingResponse } from "./speaking";
import { readFields } from "./transcript";

/** Longest single version. */
export const VERSION_SECONDS = 30;
/** Far above 30 seconds of speech. */
export const MAX_VERSION_LENGTH = 800;
/** Far above the line or two that is asked for. */
const MAX_COMMENT_LENGTH = 500;

export const TONES = ["too-direct", "too-stiff", "fits"] as const;
export type Tone = (typeof TONES)[number];

export interface ToneComment {
  audience: Audience;
  tone: Tone;
  /** In Polish. */
  comment: string;
  /** The message as a native speaker would say it to this person. */
  natural: string;
}

/** The body of `POST /register/comment`. */
export interface VersionsSubmission {
  /** The situation's id. */
  situation: string;
  /** What the Learner said to each of the three. */
  versions: Record<Audience, string>;
}

/** Body of the answer to `POST /register/comment`. */
export interface RegisterResponse extends SpeakingResponse {
  /** One for each audience, in the order of AUDIENCES. */
  comments: ToneComment[];
}

/** Reads `POST /register/comment`. Throws InvalidSubmission. */
export function parseVersions(body: unknown, { situations }: Situations): { situation: Situation; versions: Record<Audience, string> } {
  const o = readFields(body, "body", ["situation", "versions"]);
  const situation = situations.find((s) => s.id === o.situation);
  if (!situation) throw new InvalidSubmission("situation", "is not a situation of Three Ways");
  const said = readFields(o.versions, "versions", AUDIENCES);
  const version = (audience: Audience) => {
    const text = said[audience];
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_VERSION_LENGTH) {
      throw new InvalidSubmission(`versions.${audience}`, `must be text of at most ${MAX_VERSION_LENGTH} characters`);
    }
    return text.trim();
  };
  return { situation, versions: { friend: version("friend"), colleague: version("colleague"), client: version("client") } };
}

/** The JSON schema of Claude's comments. */
export function toneSchema(): Record<string, unknown> {
  const text = { type: "string" };
  const properties = { audience: { type: "string", enum: [...AUDIENCES] }, tone: { type: "string", enum: [...TONES] }, comment: text, natural: text };
  return {
    type: "object",
    additionalProperties: false,
    required: ["versions"],
    properties: { versions: { type: "array", items: { type: "object", additionalProperties: false, required: Object.keys(properties), properties } } },
  };
}

/** Claude's comments in the order of AUDIENCES; null unless there is exactly one usable comment for each. */
export function readToneComments(value: unknown): ToneComment[] | null {
  const list = typeof value === "object" && value !== null ? (value as { versions?: unknown }).versions : null;
  if (!Array.isArray(list) || list.length !== AUDIENCES.length) return null;
  const comments = AUDIENCES.flatMap((audience): ToneComment[] => {
    const found = list.find((c: unknown) => typeof c === "object" && c !== null && (c as ToneComment).audience === audience) as Record<string, unknown> | undefined;
    const tone = TONES.find((t) => t === found?.tone);
    const text = (v: unknown) => (typeof v === "string" && v.length <= MAX_COMMENT_LENGTH ? v.trim() : "");
    const [comment, natural] = [text(found?.comment), text(found?.natural)];
    return tone && comment && natural ? [{ audience, tone, comment, natural }] : [];
  });
  return comments.length === AUDIENCES.length ? comments : null;
}
