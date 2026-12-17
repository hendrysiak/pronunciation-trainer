# Phoneme-level pronunciation scoring: tool comparison

Ticket: [Which tools can score pronunciation at the phoneme level?](https://github.com/hendrysiak/pronunciation-trainer/issues/2) · As of 2026-12-16 · Exchange rates approximate (1 USD ≈ 3.6–3.7 PLN, not verified).

## Comparison table

| Option | What it measures | Quality (what is known) | Cost / free tier | Browser / phone | Recording privacy |
|---|---|---|---|---|---|
| **Azure AI Speech – Pronunciation Assessment** | Accuracy at phoneme, syllable (en-US only), word and overall level; Fluency; Completeness (reference text only); **ProsodyScore** (stress, intonation, pace, rhythm, en-US only); word errors: Omission, Insertion, Mispronunciation, UnexpectedBreak, MissingBreak, Monotone; IPA alphabet; **phoneme NBest** (what was actually said instead of the reference) [1] | Mature commercial product; no separate "word stress" field (stress only in ProsodyScore); intonation reported only as "Monotone" [1]. Unscripted mode (free speech) uses a weaker STT model; Microsoft recommends STT first, then scoring against the transcript [1] | Billed like Speech to Text Standard [2]. **F0: 5 h of audio/month free** [2]. The official price page shows no amounts (placeholders "$-") [2]; per a Microsoft Q&A thread from 11.2025 about **1–1.32 USD/h** (a volunteer's answer, unconfirmed) [3] | JS SDK with a "BrowserJS" sample, REST/WebSocket [1]; works in a phone browser (the key must be hidden behind a backend/token) | Real-time and pronunciation assessment: "Microsoft does not retain or store the data" [4]; logging off by default [5] |
| **SpeechSuper** | Phoneme, syllable, word, sentence; phoneme insertions/omissions/substitutions; **word stress (syllable stress)**, liaison, loss of plosion, rising/falling tone at sentence end; fluency, rhythm; free mode (pronunciation, fluency, grammar, vocabulary) [6]; en-US available [7] | No independent data in primary sources; richest set of prosodic features on paper [6] | Per request: sentence 0.006 USD, paragraph 0.008 USD, free speech 0.03–0.035 USD; **minimum 20 USD/month** (≈ 75 PLN) on Pay As You Go [8]. Free trial exists, limit not stated [7][8] | SDK: iOS, Android, Web, desktop; HTTP and WebSocket [6] | Audio "promptly and permanently discarded" after scoring; company in Suzhou (China), processing location not stated [9] |
| **Speechace** | Basic: word/sentence pronunciation score, phoneme and syllable feedback, **lexical stress**; Pro: + fluency, intonation, pauses/pitch/pace, IELTS/CEFR/PTE scales; Premium: + free speech [10] | No independent data in sources; product aimed at tests (IELTS/CEFR) [10] | **Basic 40 USD/month** (5000 requests of 15 s), Pro 80 USD, Premium 125 USD; overage 0.008–0.0125 USD/15 s; free trial, limit not stated [10][11] | CORS off by default, calls from a backend only [11] | FAQ says nothing about audio retention [11] |
| **wav2vec2 phoneme (local)** e.g. `facebook/wav2vec2-lv-60-espeak-cv-ft` | Recognises a **phoneme sequence (IPA)**, not words; comparing with the reference pronunciation (dictionary) gives phoneme errors [12] | No stress or intonation. Accuracy depends on how the comparison is built (GOP, see below) | Free (Apache-2.0) [12]; cost is a server/CPU | Large model (needs a server). Browser version: `speako-phoneme-recognizer` (XLS-R 300M, ONNX q8, ~355 MB, Transformers.js, 39 TIMIT phonemes) [13]; heavy for a phone | Full: audio never leaves the device/server |
| **GOP (Goodness of Pronunciation) on wav2vec2 + forced alignment** | A score for each phoneme against the reference text [14] | Radboud study 2025: correlation with expert ratings on speechocean762 only **PCC about 0.44–0.46** at phoneme level, MCC 0.17–0.37 [14]; good for flagging suspect phonemes, not for precise scoring | Free; developer work | Server (Python) | Full |
| **OpenPronounce** (ready open source) | Overall score, accuracy, fluency, "prosodic"; mispronounced words + heard phonemes; with and without text [15] | Pearson **0.85** with experts (adults, reading a known sentence, speechocean762), 0.42 for children's free speech [15]; young project (279 stars) [15] | Free, but **AGPL-3.0** (from 0.5; up to 0.4 MIT), commercial licence separately [15] | Server/Docker, HTTP API, CPU; models ~1.2 GB [15] | Full (self-hosted) [15] |
| **Montreal Forced Aligner** | Time alignment of text to phonemes (Kaldi); a building block for GOP, not a ready score [16] | Standard in phonetics; does not score on its own | Free (conda) [16] | Server/desktop only | Full |
| **Whisper (ASR)** | Word transcription | **Hides errors**: ASR "often corrects" pronunciation errors, a stronger Whisper detects them worse [17]; the decoder normalises to likely words ("height" → "hate") [18]. Useful to transcribe free speech, not to score phonemes | Free locally | Web versions exist (whisper-web, Transformers.js) [19] | Full locally |
| **Claude (app, voice mode)** | Speech is turned into text, the recording deleted, the transcript kept [20] | Claude gets text, so it **cannot hear pronunciation**; at most it can notice misrecognised words | Within the plan (Free/Pro too) [20] | iOS, Android, desktop, web [20] | Recording deleted by default [20] |
| **Claude API** | Input: text and images, **no audio** [21]; `input_audio` returns error 400 [22] | Cannot score pronunciation directly; excellent for interpreting results from Azure/GOP (JSON) and giving tips in Polish | Tokens (e.g. Haiku 5.5 from 0.10 USD/MTok input) [21] | – | – |
| *For context: audio-language models (GPT-4o-Audio)* | Word-level error detection | F1 46.3 without fine-tuning; ASR+LLM cascades ≤ 26.8 [17]; too weak as the only source of scoring | (prices not researched) | – | – |

## Recommendation

1. **Main engine: Azure Pronunciation Assessment (en-US, IPA, prosody, phoneme NBest).** The only option within budget that gives phonemes, syllables, prosody and which phoneme the learner said instead of the reference (key for typical Polish errors: /θ/→/f,t/, /æ/→/e/, /ɪ/ vs /iː/). It does not store audio [4], which fits the rule "delete recordings after scoring". The free 5 h/month [2] covers a few learners with short exercises (about 5 min of recording a day is about 2.5 h/month per person); beyond that about 1–1.3 USD/h [3] fits in 50 PLN. **To check at build time:** the current rate in the Azure calculator (the price page showed no amounts) and whether F0 limits concurrent connections.
2. **Interpretation and coaching: Claude** (project/skills or the API with Haiku/Sonnet) reads Azure's JSON and explains in Polish what to fix; Claude itself cannot hear audio [20][22].
3. **Plan B / offline mode: OpenPronounce or our own GOP on wav2vec2** on Łukasz's server. Free and fully private, but weaker and less detailed scoring, no proper prosody; mind the AGPL [15].
4. **Rejected for the start:** Speechace (min. 40 USD/month ≈ 150 PLN) [10] and SpeechSuper (min. 20 USD/month ≈ 75 PLN, data in China) [8][9]. Both exceed the budget. SpeechSuper has the best word-stress description, so it is worth considering if the budget grows. Whisper only to transcribe free speech, never as a pronunciation judge [17][18].
5. Word stress is Azure's weak point (no separate field). Plan stress exercises based on syllables and ProsodyScore, and verify the precision on a few test recordings.

## Sources

1. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment
2. https://azure.microsoft.com/en-us/pricing/details/cognitive-services/speech-services/
3. https://learn.microsoft.com/en-us/answers/questions/5608069/pricing-and-usage-of-pronunciation-assessment-feat
4. https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/speech-to-text/data-privacy-security
5. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/faq-stt
6. https://github.com/speechsuper/SpeechSuper-API-Samples
7. https://www.speechsuper.com/
8. https://www.speechsuper.com/pricing.html
9. https://www.speechsuper.com/privacy.html
10. https://www.speechace.com/api-plans/
11. https://api-docs.speechace.com/other-resources/faqs
12. https://huggingface.co/facebook/wav2vec2-lv-60-espeak-cv-ft
13. https://huggingface.co/robg/speako-phoneme-recognizer
14. https://arxiv.org/pdf/2506.12067 (Parikh et al., Radboud, 2025)
15. https://github.com/Halleck45/OpenPronounce
16. https://montreal-forced-aligner.readthedocs.io/en/latest/
17. https://arxiv.org/html/2601.14744v1 (Liu et al., NUS, 2026)
18. https://aclanthology.org/2026.nlp4call-1.8.pdf (Sohail, Ballier, 2026)
19. https://github.com/xenova/whisper-web
20. https://support.claude.com/en/articles/11101966-use-voice-mode
21. https://platform.claude.com/docs/en/about-claude/models/overview.md
22. https://platform.claude.com/docs/en/api/openai-sdk
