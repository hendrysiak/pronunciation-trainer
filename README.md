# pronunciation-trainer

A personal pronunciation trainer for Polish speakers of English (B2/C1): targeted drills on typical Polish errors, scored by Azure Pronunciation Assessment, with Claude as tutor.

Spec: `docs/spec.md` (parent issue #16). Architecture: `docs/adr/0001-pwa-worker-data-in-repo.md`. Research notes: `docs/research/`.

## Layout

| Part | What it is |
| --- | --- |
| `core/` | Framework-free TypeScript: all domain rules, pure functions, shared by app and worker |
| `worker/` | Cloudflare Worker behind Cloudflare Access: the only API boundary, holds every key |
| `app/` | Vite + Preact PWA, served from GitHub Pages; UI strings in `app/src/strings.ts` |
| `skill/` | Methodology, rubrics and prompts |
| `content/` | Catalogue, word lists, passages, scenarios as data |

## Commands

Needs Node 22+ and npm 11+ (`npm i -g npm@11`; npm 10 fails to install this tree).

```sh
npm install
npm test             # core and app with Vitest, worker in the Workers runtime
npm run typecheck
npm run dev:worker   # needs worker/.dev.vars (copy worker/.dev.vars.example)
npm run dev:app      # needs app/.env.local (copy app/.env.example)
npm run deploy:worker
npm run deploy:app   # builds app/ and force-pushes the build to the gh-pages branch
```

CI runs `npm run typecheck` and `npm test`; everything also runs locally without CI.

## Owner setup for the first deploy

1. **Worker URL.** The Worker answers on its free `workers.dev` address (preview URLs stay disabled). A custom domain is optional: add it as a route in `worker/wrangler.jsonc`.
2. **Cloudflare Access.** Enable Zero Trust on the account, then in the Worker's **Access** tab choose **Protect this Worker behind Access** with **All traffic** and a policy that allows only your email. The tab appears after the first `npm run deploy:worker`; until its secrets are set the Worker answers every request with `not_configured`. Under the application's CORS settings, let `OPTIONS` preflights through to the Worker and allow credentials from the app's origin. Copy the application's AUD tag.
3. **Worker secrets.** `npx wrangler secret put ACCESS_TEAM_DOMAIN`, `ACCESS_AUD` and `OWNER_EMAIL` (run in `worker/`). Then `npm run deploy:worker`.
4. **App.** Put the Worker's URL in `app/.env.local` as `VITE_API_URL`, run `npm run deploy:app`, and in the repo's Pages settings serve the `gh-pages` branch. If the Pages URL differs from `APP_URL` in `worker/wrangler.jsonc`, change it there.

No secret ever goes into this repo. Personal data lives only in the private data repo.
