// The Storage adapter: text files in the private data repo, written with the
// GitHub contents API. Every write names the SHA it replaces, so two devices
// writing at once cannot lose each other's data.
// https://docs.github.com/en/rest/repos/contents
import { untar } from "./tar";

export interface StoredFile {
  content: string;
  sha: string;
}

export interface Storage {
  /** The file, or null if it does not exist. */
  read(path: string): Promise<StoredFile | null>;
  /** The file's bytes as they arrive, to pass on without reading them; null if it does not exist. */
  open(path: string): Promise<ReadableStream | Uint8Array<ArrayBuffer> | null>;
  /**
   * Writes the file over the version `sha` names (null: the file must not exist yet).
   * Throws WriteConflict if the file changed since; returns the new SHA.
   */
  write(path: string, content: string | Uint8Array, sha: string | null, message: string): Promise<string>;
  /** The names of the files in a folder; empty if there is none. Reads no file, so it stays cheap as they grow. */
  list(folder: string): Promise<string[]>;
  /**
   * Every file under a folder (at any depth), with its text; empty if there is
   * none. Costs a fixed number of requests however many files there are, but
   * downloads the whole repo: only for what is rarely done by hand.
   */
  readFolder(folder: string): Promise<{ path: string; content: string }[]>;
}

/** The file changed since it was read: read it again and redo the change. */
export class WriteConflict extends Error {
  constructor(readonly path: string) {
    super(`Write conflict on ${path}`);
    this.name = "WriteConflict";
  }
}

export interface GitHubOptions {
  /** Fine-grained token with Contents read and write on this repo only. */
  token: string;
  /** owner/name */
  repo: string;
  fetchFn?: typeof fetch;
}

const API = "https://api.github.com";

/** Calls the data repo's REST API; `path` is relative to the repo. */
export function gitHubCaller({ token, repo, fetchFn = fetch }: GitHubOptions) {
  return (path: string, init: RequestInit = {}): Promise<Response> =>
    fetchFn(`${API}/repos/${repo}/${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "pronunciation-trainer-worker",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
        ...(init.headers as Record<string, string> | undefined),
      },
    });
}

export function createGitHubStorage(options: GitHubOptions): Storage {
  const call = gitHubCaller(options);

  /** GitHub answers the root's contents of an empty repo with 404 "This repository is empty." */
  async function isEmptyRepo(): Promise<boolean> {
    const res = await call("contents/");
    if (res.status !== 404) return false;
    const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
    return typeof body?.message === "string" && /empty/i.test(body.message);
  }

  function contentsPath(path: string): string {
    return `contents/${path.split("/").map(encodeURIComponent).join("/")}`;
  }

  return {
    async read(path) {
      const res = await call(contentsPath(path));
      if (res.status === 404) return null;
      if (!res.ok) throw await gitHubFailure("read", path, res);
      const body = (await res.json()) as { type?: string; sha?: string; content?: string; encoding?: string };
      if (body.type !== "file" || typeof body.sha !== "string") throw new Error(`GitHub read ${path}: not a file`);
      if (body.encoding === "base64" && typeof body.content === "string") {
        return { content: fromBase64(body.content), sha: body.sha };
      }
      // Files over 1 MB come without content: fetch the blob, which goes up to 100 MB.
      const blob = await call(`git/blobs/${body.sha}`);
      if (!blob.ok) throw await gitHubFailure("read blob", path, blob);
      const data = (await blob.json()) as { content?: string; encoding?: string };
      if (data.encoding !== "base64" || typeof data.content !== "string") {
        throw new Error(`GitHub read ${path}: unexpected blob encoding`);
      }
      return { content: fromBase64(data.content), sha: body.sha };
    },

    async open(path) {
      // Raw content has no 1 MB limit, unlike the JSON answer.
      const res = await call(contentsPath(path), { headers: { Accept: "application/vnd.github.raw+json" } });
      if (res.status === 404) return null;
      if (!res.ok || !res.body) throw await gitHubFailure("open", path, res);
      return res.body;
    },

    async write(path, content, sha, message) {
      const res = await call(contentsPath(path), {
        method: "PUT",
        body: JSON.stringify({ message, content: typeof content === "string" ? toBase64(content) : bytesToBase64(content), ...(sha ? { sha } : {}) }),
      });
      // 409: the SHA is not the current one. 422 without a SHA: the file was created meanwhile.
      if (res.status === 409 || (res.status === 422 && sha === null)) throw new WriteConflict(path);
      if (!res.ok) throw await gitHubFailure("write", path, res);
      const body = (await res.json()) as { content?: { sha?: string } };
      const newSha = body.content?.sha;
      if (typeof newSha !== "string") throw new Error(`GitHub write ${path}: no SHA in the answer`);
      return newSha;
    },

    async list(folder) {
      // The Git tree: up to 100,000 files, where the contents API stops at 1,000.
      const res = await call(`git/trees/HEAD:${folder.split("/").map(encodeURIComponent).join("/")}`);
      if (res.status === 404 || res.status === 409) {
        // No such folder, if the repo itself can be read. Otherwise an error, so that
        // a wrong token never looks like a Learner without any data.
        const root = await call("contents/");
        if (root.ok || (await isEmptyRepo())) return [];
      }
      if (!res.ok) throw await gitHubFailure("list", folder, res);
      const body = (await res.json()) as { tree?: { path?: unknown; type?: unknown }[]; truncated?: boolean };
      if (!Array.isArray(body.tree) || body.truncated) throw new Error(`GitHub list ${folder}: incomplete answer`);
      return body.tree.flatMap((e) => (e.type === "blob" && typeof e.path === "string" ? [e.path] : []));
    },

    async readFolder(folder) {
      // One archive of the default branch instead of a request per file: a
      // Worker on the free plan may make only 50 requests per call.
      const res = await call("tarball");
      // An empty repo has no archive; any other 404 (wrong repo, no access) is an error,
      // so a rebuild never replaces a good state with an empty one.
      if (res.status === 404 && (await isEmptyRepo())) return [];
      if (!res.ok || !res.body) throw await gitHubFailure("archive", folder, res);
      const archive = new Uint8Array(
        await new Response(res.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer(),
      );
      const prefix = `${folder.replace(/\/+$/, "")}/`;
      const decoder = new TextDecoder();
      return untar(archive).flatMap(({ path, data }) => {
        // Paths start with a "<owner>-<repo>-<sha>/" folder.
        const inRepo = path.slice(path.indexOf("/") + 1);
        return inRepo.startsWith(prefix) ? [{ path: inRepo, content: decoder.decode(data) }] : [];
      });
    },
  };
}

/** Only the status and GitHub's message, never the token; visible in `wrangler tail`. */
export async function gitHubFailure(action: string, path: string, res: Response): Promise<Error> {
  const body = (await res.json().catch(() => null)) as { message?: unknown } | null;
  const message = typeof body?.message === "string" ? `: ${body.message.slice(0, 200)}` : "";
  return new Error(`GitHub ${action} ${path}: HTTP ${res.status}${message}`);
}

/** UTF-8 text to base64. */
export function toBase64(text: string): string {
  return bytesToBase64(new TextEncoder().encode(text));
}

export function bytesToBase64(bytes: Uint8Array): string {
  return bytes.toBase64();
}

/** GitHub's base64 (wrapped in newlines, which the decoder skips) to UTF-8 text. */
export function fromBase64(b64: string): string {
  // The runtime's own decoder: a loop over the bytes took much of the 10 ms of CPU a
  // request gets on the free plan, once a day file held a long practice.
  return new TextDecoder().decode(Uint8Array.fromBase64(b64));
}
