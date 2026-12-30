# pronunciation-trainer

A personal pronunciation trainer for Polish speakers of English (B2/C1): targeted drills on typical Polish errors, scored by Azure Pronunciation Assessment, with Claude as tutor.

Spec: `docs/spec.md` (parent issue #16). Architecture: `docs/adr/0001-pwa-worker-data-in-repo.md`. Research notes: `docs/research/`.

## Layout

| Part | What it is |
| --- | --- |
| `core/` | Framework-free TypeScript: all domain rules, pure functions, shared by app and worker |
| `worker/` | Cloudflare Worker behind Cloudflare Access: the only API boundary, holds every key |
| `app/` | Vite + Preact PWA, served from GitHub Pages; UI strings in `app/src/strings.ts` |
| `skill/` | Methodology, rubrics and prompts, and the guide for the Claude project on Pro |
| `content/` | Catalogue, word lists, lexicon, passages, scenarios as data (see `content/README.md`) |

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

After sign-in the app opens on the **Error Profile** (from diagnoses and Free Practice in the last 4 weeks), with a **Reading Room** (books from Project Gutenberg or your own EPUBs, read aloud by an Azure voice or a LibriVox narrator with the current word highlighted; tap a word for its meaning, read a paragraph aloud or shadow it, and check what you understood) and a **scoring test**: read one sentence and see Azure's word and phoneme scores. Its "Raw Azure result" can be copied into `core/test/fixtures/` as a real fixture.

**Conversation** is a talk with Claude in a work or everyday scenario (one of 40 built in, one from your own topic, or one Claude suggests): every utterance is scored and counts as Free Practice, weak words are underlined and can be practised on the spot or in a round at the end. The partner's lines are spoken by an Azure voice (the browser's own voice if Azure is not available); in listening mode their text stays hidden until revealed. When everything the scenario is about is settled the partner says goodbye; you end the conversation or keep talking. Each conversation carries up to 3 **Focus Items** (phrases and structures from the Range Catalogue): a new one opens with a short card, and the partner makes room for it without saying it first. Afterwards Claude shows which ones you used, corrects tries with a wrong form, and suggests richer versions of up to 3 of your sentences, which you can say aloud. The places left, up to 4 in all, go to your Grammar Target and to phrases from your Phrase Sets that are due soon; a phrase used correctly counts as a good review. An item used correctly on 2 different days is acquired and replaced; how many come at once follows how quickly that happens. After a recording with a weak sound Claude gives a short tip in Polish, with links to the word in YouGlish and PlayPhrase.

**Make it harder** turns a conversation into a **Challenging Dialogue**: the partner cuts in after 20 seconds, disagrees, asks for detail or misunderstands. It is off each time you open the screen. Ten built-in scenarios are difficult talks (negotiating, refusing, complaining), which **Start** never picks. After the feedback you can have the same conversation again, at once or by the next day, and see what changed: suggestions used, weak words, speech rate and pauses.

**Targets** shows the errors being worked on; practice follows the Exercise Ladder: minimal pairs, sentences read aloud, shadowing (after the model voice, or along with it in headphones) and free response to a topic.

**Start** asks how much time you have (5, 10, 15 or 20 minutes) and builds a **Daily Plan**: a warm-up of quick cards, the Targets practised longest ago and a conversation. Any step can be skipped, each one saves its own results, and the end screen shows where the Targets stand. The plan is made in the app from `GET /state`; the Worker does nothing extra for it.

**Phrases** has the Phrase Sets, phrasal verbs and collocations in fives. A new set is shown first; then each phrase is recalled aloud from its plainer wording, in a sentence of the Learner's own, and Claude checks it. Phrases come back with FSRS; a new set is suggested when at most 10 reviews are due, and any other can be taken at any time.

**Speaking** has three exercises. **Three Ways**: one message said to a friend, a colleague and a client, with Claude's comment on the tone of each and a natural version to repeat. **Retelling**: a story told in 2 minutes, at once again in a minute and a half, and once more a week later, with speech rate and pauses side by side. **Without the Word**: a word explained in 45 seconds without saying it or three words close to it, while Claude guesses. From 15 minutes up, **Start** suggests at most one of these or a few due phrases after the conversation.

**Quick round** mixes cards of the active Targets with Word List words: one tap records, a weak card comes back three cards later, and every card counts towards promotion even if the round stops early.

The home screen also says when the next **Pronunciation Diagnosis** is due and opens the **trend** of all diagnoses against the Baseline. **To test** lists what to try out after the latest changes (`content/test-list.json`); ticks stay on the device. **Settings** has the opt-out from the two recordings kept for a human rating.

CI runs `npm run typecheck` and `npm test`; everything also runs locally without CI.

## Owner setup for the first deploy

Step-by-step guides for every account and secret (Cloudflare, Access, Azure, Anthropic, GitHub) are in [`docs/setup.md`](docs/setup.md).

No secret ever goes into this repo. Personal data lives only in the private data repo.

## Security hardening

Two independent locks guard the API: Cloudflare Access in front of the whole Worker, and the Worker itself, which verifies the Access JWT (signature, issuer, AUD, expiry) and `OWNER_EMAIL` on every request and fails closed if any setting is missing or malformed. Every response carries `no-store`, `nosniff`, HSTS and a deny-all CSP. The settings below keep the rest of the chain as strong as those two locks.

- **Your email account** can reset every other account, so it is the real master key: turn on 2FA (a passkey or security key is best).
- **Cloudflare account:** 2FA on, no other members. In Zero Trust keep only the **Cloudflare** identity provider (sign-in with this 2FA-protected account) or one other provider with 2FA, a policy that admits only you (**Cloudflare account** with no other members, or **Emails** = your address; never "Everyone" or a domain), and a session duration of 24 hours or less. Access protects **All traffic**, not only previews. Preview URLs stay off.
- **Deploy credentials:** `wrangler login` only on your own computer. If CI ever deploys, use an API token limited to *Workers Scripts: Edit* on this account, stored as a GitHub Actions secret.
- **GitHub:** 2FA on; secret scanning with push protection on this repo; a rule on `main` that requires a pull request and passing CI. The data repo is private, and its fine-grained token covers only that repo with *Contents: read and write*, expiring within a year.
- **Azure:** the F0 tier (hard free limit, no overage). The key lives only in a Worker secret; the browser gets 10-minute tokens.
- **Anthropic:** a separate workspace with a monthly spend limit; its key lives only in a Worker secret.
- **Rotation:** rotate every key yearly and at once if one may have leaked (`npx wrangler secret put <NAME>` overwrites it). Check after each deploy: opening the Worker URL in a private window must land on the Access login page, never on JSON.
