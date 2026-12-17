# Claude as a platform for the pronunciation trainer: research

Ticket: [What can be built on Claude alone (projects, skills, artifacts)?](https://github.com/hendrysiak/pronunciation-trainer/issues/3)
Date: 2026-12-16. Sources: support.claude.com, platform.claude.com, claude.com, and the artifact capabilities description returned by the Claude artifacts tool (runtime contract 0.2.110; a first-party source but not a public web page, so marked **[capabilities]**).

## TL;DR

- **Claude cannot hear pronunciation.** In every documented path (voice mode, dictation in artifacts, API) the model gets **transcribed text**, not audio. The API takes no audio input. Pronunciation scoring (phonemes, stress) must therefore be done by a separate ASR / pronunciation assessment engine. Claude can interpret the results, give feedback, plan exercises and run the audit.
- **Artifacts** can do a lot: persistent data (per person and shared), calling Claude at the viewer's cost, TTS, speech-to-text dictation. But dictation and TTS do not work for viewers outside the owner's organisation, and raw microphone access (MediaRecorder) is undocumented.
- **Multiple learners:** sharing projects and skills is only on Team/Enterprise plans. On Pro every learner would need their own account and their own copy of the project/skill.
- **Cost:** the Pro subscription is meant for one person and cannot power an app for others. The API (Haiku 5.5), on the other hand, is very cheap for text only: fractions of a cent per score.

## 1. Projects

- Projects are "self-contained workspaces with their own chat histories and knowledge bases", with their own instructions. Available on all plans, but Free is limited to 5 projects. RAG mode for a large knowledge base (up to about 10× capacity) is on paid plans. Source: https://support.claude.com/en/articles/9517075-what-are-projects
- **Sharing a project with others is Team and Enterprise only** ("Can view" / "Can edit" permissions). Source: same.
- The page gives no fixed knowledge-base size limits and does not describe mobile availability (**uncertain**, although in practice projects work in the mobile apps; not confirmed in a source).
- For us: a "Pronunciation trainer" project with instructions (learner profile, GLOSSARY, placement-test materials) works as one learner's **personal** space. On Pro it cannot be shared; each learner copies it by hand to their own account.

## 2. Skills

- Skills "extend Claude's capabilities by giving it access to specialized knowledge and workflows". Available on Free, Pro, Max, Ultra, Team and Enterprise, also in Claude Code and (beta) in the API via the code execution tool. **They require code execution to be on.** Source: https://support.claude.com/en/articles/12512180-use-skills-in-claude
- A custom skill is uploaded as a ZIP (claude.ai/plugins → Upload plugin). Source: same.
- **Sharing skills with others is Team/Enterprise only** (groups: Enterprise only). Source: same.
- The page does not mention skills in the mobile apps (**uncertain**).
- For us: a skill is a good carrier for the methodology, e.g. exercises (minimal pairs, shadowing), scoring rubrics and the audit procedure. The same skill works in claude.ai, Claude Code and the API, so it is not wasted work even if we end up with an app.

## 3. Artifacts

### 3.1 Persistent data
- An artifact can store **personal** data ("Everyone's entries are kept separate") or **shared** data ("Everyone sees and works with the same data"). Default limit 100 MB and 25,000 records per artifact, files up to 20 MB each (1 GB in total). Storage requires Pro or higher. Source: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
- [capabilities] `db`: the path `data/users/<id>/` is private "even from the owner". Read/write rules can be set per path. For signed-out viewers `db` returns `null`.
- For us: learner progress (scores, transcripts, review queue) can technically live in an artifact. **Note:** data in the private path is invisible even to the owner, so "the teacher sees the learner's results" needs deliberately designed rules (e.g. a path readable by an admin).
- An older 2025 article listed "No persistent storage" as a limitation (https://claude.com/resources/articles/claude-powered-artifacts). It is outdated: the current help article describes storage.

### 3.2 An artifact calling Claude: who pays
- "No API keys are required, and there's no cost to you". Usage "counts against each person's own plan limits rather than yours". Sources: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them and https://claude.com/resources/articles/claude-powered-artifacts (users sign in with their own Claude account).
- [capabilities] `sample` accepts only text (optionally images) and returns text. **Audio cannot be passed.** Options are `modelTier` quick/default/complex, tool use for page functions and optional web search.
- "Ask Claude" from an artifact does not work yet in the iOS/Android apps. Source: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
- For us: every learner needs a Claude account, and Free may not be enough for heavy use (limits). This moves the cost to the learner, which is either an advantage (0 PLN for the owner) or a barrier.

### 3.3 Microphone / MediaRecorder
- **The public help articles do not mention microphone or camera access in artifacts.** Checked: the artifacts article, the admin guide (https://support.claude.com/en/articles/16994751-artifacts-admin-guide-for-team-and-enterprise-plans) and installing as an app (https://support.claude.com/en/articles/18516354-install-an-artifact-as-an-app). A desktop app from an artifact can ask for notifications, keyboard shortcuts and "full access" to the computer, but the microphone is not listed. Such apps do not work on web or mobile.
- [capabilities] There is a **`dictation`** capability: "turns the viewer's speech into text for the page". The page gets **only text** (`onPartial` / `onFinal` events), not audio. Dictation works only in Chromium browsers and the desktop app, not on mobile. Also: "Viewers outside the artifact's organization never get it".
- [capabilities] There is a **`tts`** capability: reading text aloud in Claude's voice (4 voices, rate 0.7–1.5, `language: "en"`). Again: "outside viewers get `null`".
- **Uncertain:** whether raw `getUserMedia` / `MediaRecorder` works in the artifact sandbox. No source confirms or rules it out. Even if it did, there is nothing inside Claude to score the recording with: `sample` takes no audio, and artifacts cannot freely call external APIs (network limits are not publicly described; the old article said "No external API calls (yet)").
- **Uncertain:** what "organisation" means on a Pro plan. Probably the owner's personal organisation, so learners on their own Pro/Free accounts would be "outside viewers" and **would get neither dictation nor TTS**. Needs a test.

### 3.4 Sharing
- Options: "Only you", "Anyone with the link" (on Free only docs/slides/sheets and accounts older than 30 days; full on Pro and up), email invitations (beta, Pro and up), sharing within an organisation (Team/Enterprise). Most link-shared artifacts open without signing in. Source: https://support.claude.com/en/articles/9547008-share-artifacts
- But: `db` requires sign-in, `sample` counts against the viewer's limits (requires an account), and dictation and TTS are unavailable to viewers outside the organisation.
- On mobile, artifacts can be viewed and edited, but sharing settings can only be changed on web/desktop. Source: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them

## 4. Voice mode (mobile)

- "Your speech is converted to text, the recording is deleted, and the transcript is saved in your chat history." Source: https://support.claude.com/en/articles/11101966-use-voice-mode
- So **Claude gets a transcript, not audio**. The page does not say outright whether it is STT + a text model underneath, but the description points to transcription. There is no mention of pronunciation scoring. ASR transcription usually "corrects" pronunciation errors to the nearest word, so it hides exactly what we want to measure (an inference, not a quote).
- Available on all plans, iOS/Android/desktop/web. Usage counts against normal plan limits. Source: same.
- What it is good for: free conversation ("IT meeting simulation") as fluency practice, with vocabulary and grammar feedback from the transcript. **Not good for pronunciation scoring.**

## 5. Audio in the API

- The Files API and content blocks support PDF, plain text and images (jpeg/png/gif/webp), plus `container_upload` for code execution. **Audio is not supported as model input.** Source: https://platform.claude.com/docs/en/build-with-claude/files
- The official voice-app cookbook uses an external STT (ElevenLabs) and Claude gets the transcript: "Send the transcribed text to Claude". Source: https://platform.claude.com/cookbook/third-party-elevenlabs-low-latency-stt-claude-tts
- A theoretical loophole: an audio file uploaded via `container_upload` to code execution, with a script in the container (e.g. analysis in Python). **Uncertain** whether the container has the needed libraries/models (Whisper, phoneme aligner) and enough resources. Not researched, but not a "minimal maintenance" direction.
- The price list has no audio/speech items. Source: https://platform.claude.com/docs/en/about-claude/pricing

## 6. Claude Code

- Claude Code is in Pro, and limits are **shared** with claude.ai: "all activity in both tools counts against the same limits". Source: https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan
- Role in the project: **the tool for building** the app (in line with the work split on the map) and for local pipelines (e.g. a script with local ASR). Skills from claude.ai also work in Claude Code. It is not an environment for learners.

## 7. Pro vs API: cost

- **Pro:** 20 USD/month (local prices where supported), with a 5-hour and a weekly limit shared across all models and Claude Code. Source: https://support.claude.com/en/articles/8325606-what-is-the-pro-plan. The page gives no PLN price. At about 3.6–4 PLN/USD that is about 75–80 PLN plus VAT where applicable (**estimate**), i.e. more than the 50 PLN budget. It makes sense only because Łukasz already pays for Pro.
- The plan is described as a subscription "for individual consumers". For heavy or programmatic use Anthropic points to the Console and API credits. Source: same. **The Pro subscription is not a way to power an app for other people.** The exception is artifacts, where each person pays with their own plan.
- **API (USD / million tokens, input/output):** Haiku 5.5 0.10 / 0.50 (prompts ≤100k), Sonnet 5.5 2 / 10, Opus 5.5 4 / 20, Batch −50%, cache hit 0.1× or less. Source: https://platform.claude.com/docs/en/about-claude/pricing
- Estimate (mine): one score with feedback is about 2000 input and 500 output tokens, which on Haiku 5.5 is about 0.00045 USD, i.e. about 1000 scores for about 0.45 USD. On Sonnet 5.5 it is about 0.009 USD per score, i.e. about 9 USD per 1000. **The text part for a few learners fits comfortably within 50 PLN/month.** The main cost will be the external pronunciation scoring engine, outside Claude.

## 8. Can it serve multiple learners?

| Path | Multiple learners? | Recording / pronunciation scoring? |
|---|---|---|
| Project + skill on Pro | Only via manual copies on learners' accounts (sharing only Team/Enterprise) | No: voice mode gives a transcript |
| Artifact with `db` + `sample` | Yes, each learner signed in with their own account, paying with their plan | No: dictation gives text and (probably) does not work for learners outside the organisation; no audio to Claude |
| Team plan | Yes (shared projects, skills, artifacts within the organisation) | Still no audio scoring. Plus a seat minimum and a price beyond budget (Team pricing not checked) |
| Own app + API | Yes, full control of accounts | Yes, if we add an external ASR / pronunciation assessment, with Claude giving feedback |

## Recommendation: what Claude can carry and what it cannot

**Can carry:**
- The teaching brain: skills with the methodology (minimal pairs, shadowing, reading, free response), rubrics, the skills audit, interpreting pronunciation scores and generating personalised IT-context exercises. Best via the API (Haiku 5.5, cheap), with the same skill in claude.ai and Claude Code.
- Voice conversation (voice mode) as fluency and vocabulary practice, without pronunciation scoring.
- A UI prototype as an artifact for the owner (TTS, dictation, `db`), to quickly test the exercise flow.
- Building the app with Claude Code within the existing Pro subscription.

**Cannot carry:**
- **Pronunciation scoring from audio.** No Claude product passes sound to the model, so a separate engine is needed (local or cloud; a separate ticket).
- A multi-user product on the Pro subscription alone: sharing projects and skills requires Team/Enterprise, and artifact voice features do not work for viewers outside the organisation.
- A hard guarantee that recordings are deleted and control over learners' data. That is easier in our own app.

**Conclusion:** a hybrid. Our own light app (recording + external ASR/pronunciation scoring + accounts), in which Claude via the API gives feedback and runs the audit, with the methodology living in a skill. To verify by test: (1) whether `getUserMedia` works in an artifact, (2) whether a learner on a separate Pro account gets `dictation`/`tts` in a shared artifact.
