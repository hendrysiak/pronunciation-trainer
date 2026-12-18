// Builds the PWA and publishes app/dist to the gh-pages branch of `origin`.
// Runs locally, so deploys never depend on GitHub Actions.
// The gh-pages branch holds only the latest build (it is force-pushed).
import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const run = (cmd, args, opts = {}) =>
  execFileSync(cmd, args, { stdio: "inherit", ...opts });
const read = (cmd, args) => execFileSync(cmd, args, { encoding: "utf8" }).trim();

if (!process.env.VITE_API_URL && !existsSync("app/.env.local") && !existsSync("app/.env.production.local")) {
  console.error("Set VITE_API_URL (or create app/.env.local from app/.env.example) first.");
  process.exit(1);
}

const remote = read("git", ["remote", "get-url", "origin"]);
const commit = read("git", ["rev-parse", "--short", "HEAD"]);
const dirty = read("git", ["status", "--porcelain"]) !== "";

// Run npm the way it ran us: `npm` alone is not found on Windows (it is npm.cmd).
const npmCli = process.env.npm_execpath;
if (npmCli && /\.c?js$/.test(npmCli)) run(process.execPath, [npmCli, "run", "build", "-w", "app"]);
else if (process.platform === "win32") run("npm.cmd", ["run", "build", "-w", "app"], { shell: true });
else run("npm", ["run", "build", "-w", "app"]);

const out = mkdtempSync(join(tmpdir(), "trainer-pages-"));
try {
  cpSync("app/dist", out, { recursive: true });
  writeFileSync(join(out, ".nojekyll"), "");
  const git = (...args) => run("git", args, { cwd: out });
  git("init", "--quiet", "--initial-branch=gh-pages");
  git("add", "--all");
  git("commit", "--quiet", "-m", `Deploy ${commit}${dirty ? " (with uncommitted changes)" : ""}`);
  git("push", "--force", remote, "gh-pages");
  console.log("Deployed to gh-pages.");
} finally {
  rmSync(out, { recursive: true, force: true });
}
