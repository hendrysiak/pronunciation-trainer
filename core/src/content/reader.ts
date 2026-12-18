/**
 * Thrown when content data does not match its schema. Lists every problem at
 * once, each with the path to the bad value, so a broken file fails loudly
 * with everything that needs fixing.
 */
export class ContentError extends Error {
  readonly problems: readonly string[];

  constructor(what: string, problems: readonly string[]) {
    const shown = problems.slice(0, 50);
    const more = problems.length > shown.length ? `\n  … and ${problems.length - shown.length} more` : "";
    super(`${what} is invalid (${problems.length} problem${problems.length === 1 ? "" : "s"}):\n  ${shown.join("\n  ")}${more}`);
    this.name = "ContentError";
    this.problems = problems;
  }
}

/**
 * Collects problems while reading untrusted JSON. Each reader returns a value
 * of the right type (or a harmless fallback after recording a problem), so one
 * pass finds every problem instead of stopping at the first.
 */
export class Reader {
  readonly problems: string[] = [];

  fail(path: string, message: string): void {
    this.problems.push(`${path}: ${message}`);
  }

  object(value: unknown, path: string): Record<string, unknown> {
    if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      return value as Record<string, unknown>;
    }
    this.fail(path, "must be an object");
    return {};
  }

  string(value: unknown, path: string): string {
    if (typeof value === "string" && value.trim() !== "") return value;
    this.fail(path, "must be a non-empty string");
    return "";
  }

  optionalString(value: unknown, path: string): string | undefined {
    return value === undefined ? undefined : this.string(value, path);
  }

  boolean(value: unknown, path: string): boolean {
    if (typeof value === "boolean") return value;
    this.fail(path, "must be true or false");
    return false;
  }

  number(value: unknown, path: string, { integer = false, min = -Infinity, max = Infinity } = {}): number {
    if (typeof value === "number" && Number.isFinite(value) && (!integer || Number.isInteger(value)) && value >= min && value <= max) {
      return value;
    }
    this.fail(path, `must be ${integer ? "an integer" : "a number"} from ${min} to ${max}`);
    return Number.isFinite(min) ? min : 0;
  }

  oneOf<T extends string>(value: unknown, allowed: readonly T[], path: string): T {
    if (typeof value === "string" && (allowed as readonly string[]).includes(value)) return value as T;
    this.fail(path, `must be one of ${allowed.join(", ")} (got ${JSON.stringify(value)})`);
    return allowed[0]!;
  }

  array<T>(value: unknown, path: string, item: (v: unknown, path: string) => T, { minLength = 0 } = {}): T[] {
    if (!Array.isArray(value)) {
      this.fail(path, "must be an array");
      return [];
    }
    if (value.length < minLength) this.fail(path, `must have at least ${minLength} item${minLength === 1 ? "" : "s"}`);
    return value.map((v, i) => item(v, `${path}[${i}]`));
  }

  optionalArray<T>(value: unknown, path: string, item: (v: unknown, path: string) => T): T[] | undefined {
    return value === undefined ? undefined : this.array(value, path, item);
  }

  /** Records a problem for every key not in `known`, to catch typos such as `minimalPair`. */
  noExtraKeys(obj: Record<string, unknown>, known: readonly string[], path: string): void {
    for (const key of Object.keys(obj)) {
      if (!known.includes(key)) this.fail(`${path}.${key}`, "is not a known field");
    }
  }

  throwIfAny(what: string): void {
    if (this.problems.length > 0) throw new ContentError(what, this.problems);
  }
}
