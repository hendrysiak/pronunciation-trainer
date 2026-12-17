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

## Security hardening

Two independent locks guard the API: Cloudflare Access in front of the whole Worker, and the Worker itself, which verifies the Access JWT (signature, issuer, AUD, expiry) and `OWNER_EMAIL` on every request and fails closed if any setting is missing or malformed. Every response carries `no-store`, `nosniff`, HSTS and a deny-all CSP. The settings below keep the rest of the chain as strong as those two locks.

- **Your email account** receives the Access one-time PINs, so it is the real master key: turn on 2FA (a passkey or security key is best).
- **Cloudflare account:** 2FA on, no other members. In Zero Trust keep only the **One-time PIN** login method (or one identity provider with 2FA), a policy that **includes only your email** (never "Everyone" or a domain), and a session duration of 24 hours or less. Access protects **All traffic**, not only previews. Preview URLs stay off.
- **Deploy credentials:** `wrangler login` only on your own computer. If CI ever deploys, use an API token limited to *Workers Scripts: Edit* on this account, stored as a GitHub Actions secret.
- **GitHub:** 2FA on; secret scanning with push protection on this repo; a rule on `main` that requires a pull request and passing CI. The data repo is private, and its fine-grained token covers only that repo with *Contents: read and write*, expiring within a year.
- **Azure:** the F0 tier (hard free limit, no overage). The key lives only in a Worker secret; the browser gets 10-minute tokens.
- **Anthropic:** a separate workspace with a monthly spend limit; its key lives only in a Worker secret.
- **Rotation:** rotate every key yearly and at once if one may have leaked (`npx wrangler secret put <NAME>` overwrites it). Check after each deploy: opening the Worker URL in a private window must land on the Access login page, never on JSON.
