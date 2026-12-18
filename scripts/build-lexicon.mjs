#!/usr/bin/env node
// Converts the CMU Pronouncing Dictionary to Azure's en-US IPA phoneme set,
// merges the reviewed additions in content/lexicon/supplement.json and writes
// content/lexicon/lexicon.v1.json. Run once per dictionary or supplement change:
//
//   curl -sSfLo /tmp/cmudict.dict \
//     https://raw.githubusercontent.com/cmusphinx/cmudict/<commit>/cmudict.dict
//   node scripts/build-lexicon.mjs /tmp/cmudict.dict
//
// The script refuses a dictionary whose SHA-256 differs from the pinned one, so
// the stored lexicon always matches the source it names.

import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const CMU = {
  name: "CMU Pronouncing Dictionary (cmudict.dict)",
  repository: "https://github.com/cmusphinx/cmudict",
  commit: "74790861f652b15e4ac49015a90074ad62a27690",
  sha256: "81917843c7f44ce2b094ac63873c2c7a4cf802040792c455ba3ca406891c3d22",
  license: "BSD-2-Clause, Copyright (C) 1993-2015 Carnegie Mellon University; see content/lexicon/CMUDICT-LICENSE",
};

// ARPAbet (CMU) to Azure en-US IPA. AH and ER split by stress: unstressed AH is
// schwa, unstressed ER is the r-coloured schwa.
const VOWELS = {
  AA: "ɑ", AE: "æ", AO: "ɔ", AW: "aʊ", AY: "aɪ", EH: "ɛ", EY: "eɪ",
  IH: "ɪ", IY: "i", OW: "oʊ", OY: "ɔɪ", UH: "ʊ", UW: "u",
};
const CONSONANTS = {
  B: "b", CH: "tʃ", D: "d", DH: "ð", F: "f", G: "g", HH: "h", JH: "dʒ",
  K: "k", L: "l", M: "m", N: "n", NG: "ŋ", P: "p", R: "ɹ", S: "s", SH: "ʃ",
  T: "t", TH: "θ", V: "v", W: "w", Y: "j", Z: "z", ZH: "ʒ",
};
const STRESS_MARK = { 0: "", 1: "ˈ", 2: "ˌ" };

function toAzure(arpabet, line) {
  const match = /^([A-Z]+)([012])?$/.exec(arpabet);
  if (!match) throw new Error(`Bad phone ${arpabet} in: ${line}`);
  const [, base, stress] = match;
  if (base in CONSONANTS && stress === undefined) return CONSONANTS[base];
  if (stress === undefined) throw new Error(`Vowel without stress ${arpabet} in: ${line}`);
  const mark = STRESS_MARK[stress];
  if (base === "AH") return mark + (stress === "0" ? "ə" : "ʌ");
  if (base === "ER") return mark + (stress === "0" ? "ɚ" : "ɝ");
  if (base in VOWELS) return mark + VOWELS[base];
  throw new Error(`Unknown phone ${arpabet} in: ${line}`);
}

const [dictPath] = process.argv.slice(2);
if (!dictPath) {
  console.error("Usage: node scripts/build-lexicon.mjs <path to cmudict.dict>");
  process.exit(1);
}

const raw = readFileSync(dictPath);
const sha256 = createHash("sha256").update(raw).digest("hex");
if (sha256 !== CMU.sha256) {
  console.error(`cmudict.dict SHA-256 is ${sha256}, expected ${CMU.sha256} (commit ${CMU.commit}).`);
  process.exit(1);
}

/** @type {Map<string, string[]>} */
const entries = new Map();
for (const rawLine of raw.toString("utf8").split("\n")) {
  const line = rawLine.replace(/#.*$/, "").trim();
  if (!line) continue;
  const [key, ...phones] = line.split(/\s+/);
  const word = key.replace(/\(\d+\)$/, "");
  const pronunciation = phones.map((p) => toAzure(p, rawLine)).join(" ");
  const variants = entries.get(word) ?? [];
  if (!variants.includes(pronunciation)) variants.push(pronunciation);
  entries.set(word, variants);
}

const supplementPath = fileURLToPath(new URL("../content/lexicon/supplement.json", import.meta.url));
const supplement = JSON.parse(readFileSync(supplementPath, "utf8"));
for (const { word, pronunciations } of supplement.entries) {
  const variants = entries.get(word) ?? [];
  for (const p of pronunciations) if (!variants.includes(p)) variants.push(p);
  entries.set(word, variants);
}

const sorted = Object.fromEntries([...entries].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const lexicon = {
  version: 1,
  phonemeSet: "azure-en-us-ipa",
  notation:
    "Each pronunciation is a space-separated list of Azure en-US IPA phonemes. A vowel carries ˈ (primary) or ˌ (secondary) stress as a prefix; an unmarked vowel is unstressed.",
  sources: [CMU, { name: "Reviewed additions", path: "content/lexicon/supplement.json" }],
  generatedBy: "scripts/build-lexicon.mjs",
  entries: sorted,
};

const outPath = fileURLToPath(new URL("../content/lexicon/lexicon.v1.json", import.meta.url));
// One entry per line keeps diffs readable when the supplement changes.
const body = Object.entries(sorted)
  .map(([w, v]) => `    ${JSON.stringify(w)}: ${JSON.stringify(v)}`)
  .join(",\n");
const { entries: _omit, ...head } = lexicon;
const headJson = JSON.stringify(head, null, 2);
writeFileSync(outPath, `${headJson.slice(0, -2)},\n  "entries": {\n${body}\n  }\n}\n`);
console.log(`Wrote ${entries.size} words to ${outPath}`);
