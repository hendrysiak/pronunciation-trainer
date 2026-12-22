// The RecordingStore adapter: the two Fresh Passage recordings kept for the
// optional human rating. Each diagnosis's recordings live on their own branch
// of the private data repo, with no history shared with the rest. Deleting the
// branch then takes the audio out of the repo's history as well, which deleting
// a file would not do.
// https://docs.github.com/en/rest/git
import { bytesToBase64, gitHubCaller, gitHubFailure, type GitHubOptions } from "./storage";

export interface RecordingStore {
  /** Keeps one WAV recording of a diagnosis; one already kept under that name stays. */
  save(diagnosisId: string, name: string, wav: Uint8Array): Promise<void>;
  /** Ids of the diagnoses with kept recordings. */
  list(): Promise<string[]>;
  /** Deletes every recording of a diagnosis; nothing happens if there are none. */
  remove(diagnosisId: string): Promise<void>;
}

const PREFIX = "recordings/";

export function recordingBranch(diagnosisId: string): string {
  return `${PREFIX}${diagnosisId}`;
}

export function createGitHubRecordings(options: GitHubOptions): RecordingStore {
  const call = gitHubCaller(options);

  async function post(path: string, body: unknown): Promise<string> {
    const res = await call(path, { method: "POST", body: JSON.stringify(body) });
    if (!res.ok) throw await gitHubFailure("create", path, res);
    const { sha } = (await res.json()) as { sha?: unknown };
    if (typeof sha !== "string") throw new Error(`GitHub create ${path}: no SHA in the answer`);
    return sha;
  }

  /** A new branch that starts from a commit without parents, holding only this file. False if the branch exists. */
  async function createBranch(branch: string, file: string, content: string, message: string): Promise<boolean> {
    const blob = await post("git/blobs", { content, encoding: "base64" });
    const tree = await post("git/trees", { tree: [{ path: file, mode: "100644", type: "blob", sha: blob }] });
    const commit = await post("git/commits", { message, tree, parents: [] });
    const res = await call("git/refs", { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: commit }) });
    if (res.status === 422) return false;
    if (!res.ok) throw await gitHubFailure("create branch", branch, res);
    return true;
  }

  return {
    async save(diagnosisId, name, wav) {
      const branch = recordingBranch(diagnosisId);
      const file = `${name}.wav`;
      const content = bytesToBase64(wav);
      const message = `Keep ${file} for the human rating`;
      for (let tries = 1; ; tries++) {
        const res = await call(`contents/${file}`, { method: "PUT", body: JSON.stringify({ message, content, branch }) });
        // 422: the file is there already, from an earlier try whose answer was lost.
        if (res.ok || res.status === 422) return;
        // No branch yet; or, on a conflict, another chunk was written at the same moment.
        if (res.status === 404 && (await createBranch(branch, file, content, message))) return;
        if ((res.status !== 404 && res.status !== 409) || tries >= 2) throw await gitHubFailure("write", `${branch}:${file}`, res);
      }
    },

    async list() {
      const res = await call(`git/matching-refs/heads/${PREFIX}`);
      if (!res.ok) throw await gitHubFailure("list", PREFIX, res);
      const refs = (await res.json()) as { ref: string }[];
      return refs.map((r) => r.ref.slice(`refs/heads/${PREFIX}`.length));
    },

    async remove(diagnosisId) {
      const branch = recordingBranch(diagnosisId);
      const res = await call(`git/refs/heads/${branch}`, { method: "DELETE" });
      // 422 "Reference does not exist": nothing to delete.
      if (!res.ok && res.status !== 422 && res.status !== 404) throw await gitHubFailure("delete branch", branch, res);
    },
  };
}
