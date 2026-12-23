// Matches LibriVox recordings to books, for the human narrator in the Reading
// Room. For every books/<id>/narrator/request.json in the data repo it
// downloads the wanted sections, has whisperX hear when each word is said, and
// writes word times by chapter next to the request.
//
//   node scripts/narrator/sync.mjs --data ../my-data-repo [--push]
//
// Needs Node 22.18 or later, and whisperX with ffmpeg on the PATH. Runs in GitHub
// Actions (workflow.yml here) or on any computer: see docs/setup.md.
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { matchNarration, withPart } from "../../core/src/narration.ts";

const { values: options } = parseArgs({
  options: {
    /** A clone of the data repo. */
    data: { type: "string" },
    /** Commits and pushes after every section, so a run that is cut short loses at most one. */
    push: { type: "boolean", default: false },
    /** small.en is enough: a misheard word only borrows its time from its neighbours. */
    model: { type: "string", default: "small.en" },
    whisperx: { type: "string", default: "whisperx" },
  },
});
if (!options.data) {
  console.error("Usage: node scripts/narrator/sync.mjs --data <clone of the data repo> [--push] [--model small.en] [--whisperx whisperx]");
  process.exit(2);
}

const books = join(options.data, "books");
let failed = 0;
for (const id of existsSync(books) ? readdirSync(books) : []) {
  if (existsSync(join(books, id, "narrator", "request.json"))) await syncBook(id);
}
process.exit(failed > 0 ? 1 : 0);

async function syncBook(id) {
  const folder = join(books, id, "narrator");
  const file = (name) => join(folder, name);
  const request = readJson(file("request.json"));
  const old = readJson(file("status.json"));
  const status = old?.recording === request.recording ? old : { recording: request.recording, sections: {} };
  if (status.finished === request.requestedAt) return;
  const book = readJson(join(books, id, "book.json"));

  for (const section of request.sections.filter((s) => request.wanted.includes(s.number))) {
    const done = status.sections[section.number];
    if (done && !done.error) continue;
    console.log(`${id}: section ${section.number} (${section.title}), ${Math.round(section.seconds / 60)} min`);
    try {
      const found = matchNarration(book, await hear(section.url));
      for (const { chapter, words } of found) {
        const path = file(`chapter-${chapter}.json`);
        writeJson(path, withPart(readJson(path), request.recording, { section: section.number, url: section.url, words }));
      }
      status.sections[section.number] = found.length > 0 ? { chapters: found.map((c) => c.chapter) } : { chapters: [], error: "not found in the book" };
      console.log(found.length > 0 ? `  chapters ${found.map((c) => `${c.chapter} (${c.words.length} words)`).join(", ")}` : "  not found in the book");
    } catch (error) {
      failed++;
      status.sections[section.number] = { chapters: [], error: String(error.message).slice(0, 200) };
      console.error(`  failed: ${error.message}`);
    }
    writeJson(file("status.json"), status);
    push(`Match section ${section.number} of ${id} to its text`);
  }
  status.finished = request.requestedAt;
  writeJson(file("status.json"), status);
  push(`Finish matching ${id}`);
}

/** Every word said in an MP3, with its time in seconds. */
async function hear(url) {
  const work = mkdtempSync(join(tmpdir(), "narrator-"));
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`download: HTTP ${res.status}`);
    const mp3 = join(work, "section.mp3");
    writeFileSync(mp3, Buffer.from(await res.arrayBuffer()));
    run(options.whisperx, [mp3, "--model", options.model, "--language", "en", "--device", "cpu", "--compute_type", "int8", "--vad_method", "silero", "--output_format", "json", "--output_dir", work]);
    return readJson(join(work, "section.json")).segments.flatMap((s) => s.words ?? []);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

/** The app writes to the data repo too, so what is there comes first. */
function push(message) {
  if (!options.push) return;
  const git = (...args) => run("git", ["-C", options.data, ...args]);
  git("add", "books");
  // The same failure as last time changes nothing.
  if (spawnSync("git", ["-C", options.data, "diff", "--cached", "--quiet"]).status === 0) return;
  git("commit", "--quiet", "--message", message);
  for (let tries = 1; ; tries++) {
    try {
      git("pull", "--quiet", "--rebase");
      git("push", "--quiet");
      return;
    } catch (error) {
      if (tries >= 3) throw error;
    }
  }
}

function run(command, args) {
  const { status, error } = spawnSync(command, args, { stdio: "inherit" });
  if (error) throw new Error(`${command}: ${error.message}`);
  if (status !== 0) throw new Error(`${command} ended with ${status}`);
}

function readJson(path) {
  return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : null;
}

function writeJson(path, value) {
  writeFileSync(path, `${JSON.stringify(value)}\n`);
}
