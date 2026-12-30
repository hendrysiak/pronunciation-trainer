# Owner setup: accounts and secrets

Step-by-step guides for every account the trainer needs. Do them in this order. Every secret goes in with `npx wrangler secret put <NAME>` run in `worker/` (or, for local development only, in the git-ignored `worker/.dev.vars`). Never paste a secret into a chat, an issue or a commit.

Prerequisites: Node 22 or later, npm 11 (`npm install -g npm@11`), then `npm install` in the repo root. Use Chrome or Firefox for the Cloudflare dashboard (sign-in can fail in Safari).

| Secret / var | Where it comes from | Kind |
| --- | --- | --- |
| `ACCESS_TEAM_DOMAIN` | Zero Trust team domain, `https://<team>.cloudflareaccess.com` | secret |
| `ACCESS_AUD` | AUD tag of the Worker's Access application | secret |
| `OWNER_EMAIL` | The email you sign in to Cloudflare with | secret |
| `AZURE_SPEECH_KEY` | Azure Speech resource, Keys and Endpoint, KEY 1 | secret |
| `AZURE_SPEECH_REGION` | Region of that resource (`swedencentral`) | var in `wrangler.jsonc` |
| `ANTHROPIC_API_KEY` | Claude Console key in the `pronunciation-trainer` workspace | secret |
| `GITHUB_TOKEN` | Fine-grained token for the data repo only | secret |
| `DATA_REPO` | `owner/pronunciation-trainer-data` | var in `wrangler.jsonc` |

## 1. Cloudflare account and Worker

1. Sign up at dash.cloudflare.com (free plan) and turn on 2FA. Add no other members.
2. **Workers & Pages**: pick your free `workers.dev` subdomain. The Worker will answer on `https://pronunciation-trainer-api.<subdomain>.workers.dev`. No custom domain is needed.
3. In `worker/`: `npx wrangler login`, then `npm run deploy`. Until its secrets are set the Worker answers every request with `not_configured`.

## 2. Zero Trust and Access

1. Open **Zero Trust**, choose a team name and the **Free** plan.
2. **Integrations → Identity providers**: keep only **Cloudflare** (the default for new organizations since mid-2026; you sign in with your Cloudflare account and its 2FA). Remove One-time PIN and anything else.
3. Find the team domain under **Zero Trust → Settings** (team name). Check it: `https://<team>.cloudflareaccess.com/cdn-cgi/access/certs` must show JSON with `keys`. The domain on the login page can differ; trust the settings and this check.
4. **Workers & Pages → pronunciation-trainer-api → Access → Protect this Worker behind Access**: scope **All traffic**, policy **Cloudflare account** (Allow) or **Emails** = your address, session duration **24 hours**. Apply.
5. Check in a private window: the Worker URL must show the Cloudflare Access login, never JSON.
6. **Zero Trust → Access → Applications →** the Worker's application: in its CORS settings turn on **Bypass OPTIONS requests to origin** (the Worker answers preflights and allows only the app's origin). Copy the **Application Audience (AUD) Tag** (64 hex characters).
7. In `worker/`: `npx wrangler secret put ACCESS_TEAM_DOMAIN`, `ACCESS_AUD`, `OWNER_EMAIL`. Secrets apply without a redeploy.
8. Open `<worker URL>/session` and sign in: it answers with your learner id and email. On `forbidden`, run `npx wrangler tail` and reload: the log line `access: token rejected {"reason": …}` says why (`keys_unavailable` usually means a wrong team domain, `wrong_audience` a wrong AUD).

## 3. Azure Speech (F0, free)

1. Create an account at portal.azure.com and turn on 2FA. Azure asks for a card; F0 never charges and never upgrades itself.
2. **Create a resource → Speech (Microsoft)**: new resource group `pronunciation-trainer`, region **Sweden Central** (West Europe takes no new customers; North Europe or Germany West Central also work), pricing tier **Free F0**.
3. **Keys and Endpoint → KEY 1** → `npx wrangler secret put AZURE_SPEECH_KEY`. If the region differs, change `AZURE_SPEECH_REGION` in `worker/wrangler.jsonc`.
4. **Cost Management → Budgets → Add**: monthly, amount 1 (USD or local), alerts at 50% actual and 100% forecasted to your email.

## 4. Anthropic (Claude API)

1. Sign in at platform.claude.com and turn on 2FA.
2. **Billing**: buy prepaid credits (e.g. 5 USD) and leave auto-reload off.
3. **Workspaces → Create workspace** `pronunciation-trainer`, with a monthly spend limit (e.g. 5 USD).
4. **API keys → Create key** in that workspace. When asked where the code runs, choose **Somewhere else** (API key): Cloudflare Workers is not one of the keyless clouds. Note its expiry date.
5. `npx wrangler secret put ANTHROPIC_API_KEY`.

## 5. GitHub: data repo and token

1. Create the **private** repo `pronunciation-trainer-data` with a README.
2. **Settings → Developer settings → Fine-grained tokens → Generate**: name `pronunciation-trainer-worker`, expiry one year, resource owner you, **Only select repositories** → the data repo, **Repository permissions → Contents: Read and write**. Nothing else.
3. `npx wrangler secret put GITHUB_TOKEN`. Note the expiry date.
4. Redeploy the Worker (`npm run deploy` in `worker/`). The first deploy after this change also creates the `DailyLimits` Durable Object that counts the daily request limits; it is SQLite-backed, so it runs on the free plan with no setup.
5. Check: record one sentence in the app. Under the score it says "Saved to your history", and the data repo gets `attempts/<day>.jsonl` and `state.json`.

What the Worker writes to the data repo (scores and transcripts; the only audio is the two recordings below):

- `attempts/YYYY-MM-DD.jsonl`: append-only, one Attempt per line, grouped by UTC day. Each line has `id`, `learnerId`, `schemaVersion`, `createdAt`.
- `failures/YYYY-MM-DD.jsonl`: append-only, one recording without a score per line: what was to be said, why there is no score, and what Azure heard instead. No audio. Nothing is counted from it, so it can be deleted.
- Branches `recordings/<diagnosis id>`: the Fresh Passage recordings (`fresh-1.wav`, …) of the first Baseline diagnosis and of the one after 6 months, for the optional human rating. Each branch shares no history with `main`, so the opt-out in the app's **Settings** takes the audio out of the repo's history by deleting the branch (GitHub removes the unreferenced data on its own schedule).
- `books/`: imported books with the audio Azure made for them, and the narrator's word times (section 9).
- `reading.json`: the place in each book, reading time and words by day, and the results of Comprehension Checks. Do not delete it: it cannot be rebuilt.
- `vocabulary.json`: the Vocabulary List with its reviews. Do not delete it: it cannot be rebuilt.
- `practice-days.json`: the days that count for the streak, in the time zone of the device. Do not delete it: time without a recording (reading, written grammar) is kept nowhere else.
- `state.json`: the derived state (counts per day, diagnoses, Targets, settings), rewritten on every write. So that it does not grow with the years, older days keep less: error examples for 4 weeks, error counts for 12, totals for a year. The full history is in `attempts/`. If it is lost or wrong, `POST /state/rebuild` counts it again from the day files. That also happens by itself when the file is missing or the Error Catalogue has a new version: a little with each `GET /state`, which the app repeats until `recount` is gone from the file. Until then the old numbers stay.
- `passages/fresh-index.json`: the words of every Fresh Passage, so that none is used twice. If it is deleted, it is made again from `passages/fresh/`.
- `grammar/YYYY-MM-DD.jsonl`: append-only, one Grammar Check or analysed text per line, with the errors found.
- `grammar.json`: the numbers behind the Grammar Profile and its trend, for the last 24 weeks; the full history is in `grammar/`. If it is wrong, `POST /grammar/rebuild` counts it again from the day files; run it also after deleting the file, or it starts from zero.
- `audits.json`: the Skills Audits with their levels, and the EF SET and Vocabulary Size Test results. `audits/<id>.json`: one audit with its tasks, answers and report. Do not delete them: they cannot be rebuilt.
- `grammar-targets.json`: the Grammar Targets, their latest sessions and Target Checks. Do not delete it: it cannot be rebuilt.

## 5a. Workers AI (Whisper)

Nothing to set up: the `AI` binding in `worker/wrangler.jsonc` works on the free plan after the next `npm run deploy` in `worker/`. The free allowance is 10,000 neurons a day, and `whisper-large-v3-turbo` takes about 47 neurons per minute of audio ([pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), checked 2026-12-22). One diagnosis needs under a minute. On the free plan Whisper stops at the limit instead of costing money. `npm run dev:worker` uses the real Workers AI too, so it needs `wrangler login`.

## 6. GitHub: protect this repo

1. **Settings → Advanced Security**: turn on **Secret Protection** and **Push protection** (free for public repos).
2. **Settings → Rules → Rulesets → New branch ruleset** `main`, active, target the default branch: restrict deletions, block force pushes, require a pull request (0 approvals), require the `test` status check.

## 7. Reminders

Calendar reminders 2 weeks before each key expires (Anthropic key, GitHub token) and a yearly rotation of all keys (`npx wrangler secret put <NAME>` overwrites a secret; then revoke the old key).

## 8. App

1. `app/.env.local`: `VITE_API_URL=<worker URL>`.
2. `npm run deploy:app` (works on Windows too).
3. Repo **Settings → Pages**: deploy from branch `gh-pages`, folder `/`.
4. Open the Pages URL, press **Sign in**, then **Try again**: it shows "Signed in as …". If the Pages URL differs from `APP_URL` in `worker/wrangler.jsonc`, change it there and redeploy the Worker.

Known limit: the Access cookie belongs to `workers.dev`, a different site from `github.io`. Browsers that block third-party cookies (Safari, Brave, Firefox strict mode) do not send it, so the app cannot reach the Worker there.

## 8a. When the app says the server did not answer

The browser shows the same error for being offline, an expired sign-in and a Worker that was stopped mid-request. The Worker's logs tell them apart: **Workers & Pages → pronunciation-trainer-api → Observability**, at the time of the error. They are kept for a few days ([Workers Logs](https://developers.cloudflare.com/workers/observability/logs/workers-logs/), checked 2026-12-23) and hold no recordings or transcripts.

- Outcome `exceededCpu`: the request used more than the 10 ms of CPU the free plan allows ([limits](https://developers.cloudflare.com/workers/platform/limits/)).
- Another outcome than `ok`, or a warning: the message says what failed.
- No entry at all: the request never reached the Worker. The device was offline, or the 24-hour Access sign-in had expired.

## 9. Human narrator (optional)

LibriVox recordings have no word times, so a job in the **data repo** makes them: it hears a recording with whisperX and matches it to the book. Without it everything else in the Reading Room works; a chosen recording just stays "being matched".

1. In the data repo: **Add file → Create new file**, name `.github/workflows/narrator.yml`, and paste [`scripts/narrator/workflow.yml`](../scripts/narrator/workflow.yml). Commit to `main`. The Worker cannot do this: its token may only change contents, not workflows.
2. In a book, choose **Human narrator → Find recordings → Use**. The app asks for the sections around the open chapter, at most 4 at a time, and that commit starts the job.
3. When the job is green under **Actions**, open the book again. For later chapters press **Prepare this chapter and the next ones**.

The job runs on GitHub's CPU and uses the Actions minutes of a private repo (2,000 a month on the free plan: [billing](https://docs.github.com/en/billing)). How long a section takes has not been measured yet: look at the first run.

It also runs on your own computer, with Node 22.18 or later, ffmpeg and `pip install whisperx==3.8.6`:

```
git -C ../pronunciation-trainer-data pull
node scripts/narrator/sync.mjs --data ../pronunciation-trainer-data --push
```

## 10. The Claude project on Pro

A project on claude.ai that reads your audit reports and helps you plan. It works from a copy of files on GitHub; the app does not need it. Steps checked on 2026-12-23 in [Use the GitHub integration](https://support.claude.com/en/articles/10167454-use-the-github-integration).

1. On claude.ai: **Projects → New project**, name it `Pronunciation trainer`. Keep it private: it will hold your results.
2. In the project knowledge, press **+ → GitHub** and connect your account if asked. The data repo is private, so the Claude GitHub App needs access to it: on github.com, **Settings → Applications → Claude → Configure → Repository access**, add `pronunciation-trainer-data`.
3. Add the repo `hendrysiak/pronunciation-trainer` and choose only the folder `skill` (the guide, the rubrics and the prompts) and the file `GLOSSARY.md`.
4. Press **+ → GitHub** again, add `pronunciation-trainer-data` and choose only `audits.json`, the folder `audits`, `state.json`, `grammar.json` and `grammar-targets.json`. Leave out `attempts` and the other folders: they are large and the guide does not use them. `audits.json` and `audits` appear with your first audit.
5. In the project's instructions paste:

   > Follow `skill/SKILL.md` from the project knowledge. Answer in Polish. Read my latest audit report from `audits.json` and `audits/` before you say anything about my level or plan. If you cannot find it, tell me which file is missing.

6. **After every audit press "Sync now"** on the data repo's source: the project does not see new files by itself.
7. Check: ask "Omów mój ostatni raport z audytu". The answer must name the date and the levels you see in the app under **Progress → CEFR levels**.

The project only gets the content of the chosen files, and the guide tells it to change nothing. The Claude GitHub App itself may have wider rights on the repos you grant it, for example when you also use Claude Code. To take the access back, remove the data repo in step 2 and delete the source from the project.
