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

## Security

- No secret ever goes into this repo. Worker secrets go through `wrangler secret`; local values go in `.dev.vars` (git-ignored).
- Personal data (results, transcripts, profile, reports) lives only in the private data repo, never here.
