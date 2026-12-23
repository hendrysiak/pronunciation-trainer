# pronunciation-trainer

Pronunciation trainer for Polish speakers of English at B2/C1, focused on intelligibility, with a skills audit and placement test. Single learner for now.

## Agent skills

Skills from mattpocock/skills are vendored in `skills/mattpocock/`.

### Issue tracker

Issues, the planning map and build tickets live as GitHub issues in `hendrysiak/pronunciation-trainer`. See `docs/agents/issue-tracker.md`.

### Triage labels

Default triage vocabulary (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`) as GitHub labels. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

## Test List

Łukasz tests changes by hand on a phone, from the Test List in the app (**To test**). Every PR with a change to check in the app adds its items to `content/test-list.json`, in the same PR: at the end, with the next number, in Polish. A fix of something already on the list gets a new item. Rules: `content/README.md`, "Test List". A PR with nothing to see in the app (refactoring, docs, tests) adds none.

## Security

- No secret ever goes into this repo. Worker secrets go through `wrangler secret`; local values go in `.dev.vars` (git-ignored).
- Personal data (results, transcripts, profile, reports) lives only in the private data repo, never here.
