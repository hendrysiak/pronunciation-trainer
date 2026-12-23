import { GAP, exerciseItemProblems, type GrammarCatalogue, type PatternKind } from "./grammar";
import { Reader } from "./reader";

/** Questions per Grammar Catalogue item: enough to say how often it goes wrong. */
export const CHECK_QUESTIONS_PER_ITEM = 5;

/** One closed question of the Grammar Check: pick a form, or type it when there are no options. */
export interface CheckQuestion {
  /** `GR1-1`: the item's code and the question's number. */
  id: string;
  code: string;
  instruction: string;
  /** A sentence with one gap `___`. */
  prompt: string;
  /** `—` stands for no word. */
  options?: string[];
  answer: string;
  /** Other answers scored as correct. */
  accept?: string[];
}

export interface GrammarCheck {
  version: number;
  /** For every catalogue item, in its order, its questions in the order they are asked. */
  items: { code: string; questions: CheckQuestion[] }[];
}

const KINDS: readonly PatternKind[] = ["choice", "gap"];

/**
 * Reads and validates the Grammar Check. Each question follows a choice or gap
 * pattern of its catalogue item, with its own options or the pattern's. Throws
 * a ContentError listing every problem.
 */
export function loadGrammarCheck(data: unknown, catalogue: GrammarCatalogue): GrammarCheck {
  const r = new Reader();
  const root = r.object(data, "grammarCheck");
  r.noExtraKeys(root, ["version", "catalogueVersion", "items"], "grammarCheck");
  const version = r.number(root.version, "grammarCheck.version", { integer: true, min: 1 });
  if (root.catalogueVersion !== catalogue.version) r.fail("grammarCheck.catalogueVersion", `must be ${catalogue.version}`);
  const prompts = new Set(catalogue.items.flatMap((i) => i.patterns.map((p) => p.sample.prompt)));

  const items = r.array(root.items, "grammarCheck.items", (value, path) => {
    const o = r.object(value, path);
    r.noExtraKeys(o, ["code", "questions"], path);
    const code = r.string(o.code, `${path}.code`);
    const patterns = catalogue.items.find((i) => i.code === code)?.patterns ?? [];
    const questions = r.array(o.questions, `${path}.questions`, (v, p): CheckQuestion => {
      const { pattern: patternId, options: own, ...item } = r.object(v, p);
      const prompt = r.string(item.prompt, `${p}.prompt`);
      if (prompts.has(prompt)) r.fail(`${p}.prompt`, "is used twice, here or as a pattern's sample");
      prompts.add(prompt);
      const pattern = patterns.find((x) => x.id === patternId);
      if (!pattern || !KINDS.includes(pattern.kind)) {
        r.fail(`${p}.pattern`, `must be a choice or gap pattern of ${code}`);
        return { id: "", code, instruction: "", prompt, answer: "" };
      }
      const options = r.optionalArray(own, `${p}.options`, (x, q) => r.string(x, q)) ?? pattern.options;
      if (options && (options.length < 2 || new Set(options).size !== options.length)) r.fail(`${p}.options`, "must be at least 2 different options");
      const { options: _, ...rest } = pattern;
      for (const problem of exerciseItemProblems({ ...rest, ...(options ? { options } : {}) }, item)) r.fail(p, problem);
      return {
        id: `${code}-${Number(/\[(\d+)\]$/.exec(p)![1]) + 1}`,
        code,
        instruction: pattern.instruction,
        prompt,
        ...(options ? { options } : {}),
        answer: item.answer as string,
        ...(item.accept === undefined ? {} : { accept: item.accept as string[] }),
      };
    });
    if (questions.length !== CHECK_QUESTIONS_PER_ITEM) r.fail(`${path}.questions`, `must be ${CHECK_QUESTIONS_PER_ITEM} questions`);
    return { code, questions };
  });
  if (items.map((i) => i.code).join() !== catalogue.items.map((i) => i.code).join()) {
    r.fail("grammarCheck.items", "must be every Grammar Catalogue item, in its order");
  }
  r.throwIfAny("Grammar Check");
  return { version, items };
}

/** The question's sentence with an answer in its gap; without one the gap stays. */
export function filledSentence(question: Pick<CheckQuestion, "prompt">, answer: string): string {
  // The verb in brackets after a gap is a hint, not part of the sentence.
  const [before = "", after = ""] = question.prompt.split(GAP);
  const word = answer.trim() === "" ? GAP : answer.trim() === "—" ? "" : answer.trim();
  const sentence = `${before}${word}${after.replace(/^\s*\([^)]*\)/, "")}`.replace(/\s+/g, " ").trim();
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}
