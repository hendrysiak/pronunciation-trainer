# content

Learning content as data, so changing it needs no code change. The core loads and validates every file (`loadCatalogue`, `loadWordList`, `loadLexicon`, `loadGrammarCatalogue`, `loadGrammarCheck`, `loadRangeCatalogue`, `loadPhraseSets`, `loadScenarios`, `loadBehaviours`, `loadTestList`) and throws a `ContentError` that lists every problem, with its path, when an entry is malformed. Never put personal data here: results, transcripts and the profile live only in the private data repo.

| File | What it is |
| --- | --- |
| `error-catalogue.v1.json` | Error Catalogue v1: the 20 items of research note 11 in priority order, each with a detector |
| `word-list.v1.json` | Word List v1: 140 words: the 52 starter words (24 IT, 28 everyday), and 88 more everyday words marked `reviewOnly` |
| `lexicon/lexicon.v1.json` | Pronunciation lexicon: the CMU Pronouncing Dictionary in Azure en-US IPA, plus reviewed additions. Generated, do not edit by hand |
| `lexicon/supplement.json` | Reviewed additions to the lexicon (words CMU lacks, weak forms, common GA variants), each with its reason |
| `diagnostic-passage.v1.json` | Diagnostic Passage v1: the fixed text of every Pronunciation Diagnosis, in chunks of a sentence or two with prosodic annotations. Needs Łukasz's approval |
| `grammar-catalogue.v1.json` | Grammar Catalogue v1: the 17 grammar items of research note 39 in priority order, each with a Polish explanation, examples and item patterns |
| `grammar-check.v1.json` | Grammar Check v1: 5 closed questions for each Grammar Catalogue item |
| `range-catalogue.v1.json` | Range Catalogue v1: the phrases and structures of research note 66 in priority order, each with a Polish explanation, examples and, for phrases, the forms that count as a use |
| `phrase-sets.v1.json` | Phrase Sets v1: the phrasal verbs and collocations of research note 73 in sets of 5, most useful first, each with the plainer wording, a Polish explanation, examples and a typical mistake |
| `free-speech-topics.v1.json` | Topics for the 1–2 minutes of free speech in a Pronunciation Diagnosis, one per diagnosis in turn |
| `three-ways.v1.json` | Situations for Three Ways: what to get across (`situation`) and who the `friend`, `colleague` and `client` are |
| `retelling-topics.v1.json` | Stories to tell in Retelling; kept apart from the diagnosis topics |
| `guess-cards.v1.json` | Cards for Without the Word: the `word`, 3 `banned` words, `forms` (irregular forms and close relatives that are not allowed either; regular endings need no entry), `accept` (other names that count as guessed) and an `example` explanation, which loading checks against the card's own rule |
| `scenarios.v1.json` | Conversation scenarios: what the Learner does (`brief`), who Claude plays (`partner`) and the partner's first line (`opening`). Those with the area `difficult` (negotiating, refusing, complaining) are only ever picked by hand |
| `audit-tasks.v1.json` | The tasks of a Skills Audit, taken in turn from audit to audit: speaking tasks (`presentation`, `role-play`, `discussion`), written like conversation scenarios, and writing tasks with the points to cover |
| `partner-behaviours.v1.json` | How the partner makes a Challenging Dialogue harder, as the Learner sees it; `turnSeconds` limits the Learner's turn. What the partner is told is in the partner prompt (`skill/prompts`), under the same ids |
| `exercise-sets.v1.json` | Exercise sets for Targeted Practice, one per Error Catalogue item, by Exercise Ladder rung: `minimalPairs` (at least 6 for every hard item, each pair read as one recording), `sentences` to read aloud, `shadowing` lines and free-response `prompts`. A test checks every word against the lexicon and that each sentence is full of its item |
| `test-list.json` | The Test List: what Łukasz tries out in the app after a change (see below) |
| `gutenberg-catalogue.v1.json` | The English books of Project Gutenberg with their authors and well-known characters, which the Reading Room searches. Generated, do not edit by hand |
| `lexicon/CMUDICT-LICENSE` | The CMU dictionary's licence (BSD-2-Clause), which its redistribution requires |

## Versions and sources

Every file except `test-list.json` carries a `version`; the filename carries it too. A change that alters what is measured (an item's detector, a word's IPA) is a new version, because it changes what results mean. The Word List names the `catalogueVersion` it was written for, and loading fails if the two do not match.

Catalogue items and Word List words name their sources as numbers into the file's `references`, which repeat the source list of `docs/research/11-error-catalogue-and-word-list.md`. A Word List word with `"basis": "own-selection"` has no study behind it: it is a hypothesis for the diagnosis to confirm. A word with `"reviewOnly": true` comes up in reviews but is never said in a diagnosis, so adding one does not make diagnoses longer or change what they measure, and needs no new version.

## Notation

All IPA uses the phonemes Azure Pronunciation Assessment reports for en-US, so the content compares directly with Azure's `Phoneme` field: /i/ not /iː/, /ɹ/ not /r/, ASCII /g/, no length mark and no flap. (Research note 11 writes /r/ for readability; the content uses /ɹ/.) The core's `AZURE_EN_US_PHONEMES` is the list.

- In the catalogue and the Word List, IPA is written the usual way, without slashes: `dɪˈvɛləp`, one transcription per word of a phrase. A word of more than one syllable needs a primary stress mark.
- In the lexicon, a pronunciation is space-separated phonemes with the stress mark on the vowel: `d ɪ v ˈɛ l ə p`.

A test checks that the lexicon covers every Word List word and every word of every catalogue example, minimal pair and weak form, and that the IPA given there equals one of the lexicon's pronunciations, with primary stress on the same vowel.

## Detectors

Each catalogue item has a `detector`: which places in speech are opportunities for the item, and what counts as an error there. The Error Profile divides errors by opportunities.

- `phoneme` (every sound item): `opportunities` are rules naming target phonemes and their context in the word (`before`, `notBefore`, `after`, `notAfter`, `stress`), using phonemes or classes such as `stressed-vowel`, `voiced-consonant` and `#` for a word boundary. An opportunity is an `error` when its phoneme score is below `scoreBelow`, when Azure's NBest puts one of the listed `substitutions` first, or when one of `insertionsAfter` follows it. The core's `phonemeOpportunities` applies the rules to a word.
- `word-stress` (A1), `function-word` (R2, with the expected weak forms), `word-pair` (M1, M2: the end of one word and the start of the next) and `utterance` (R1 by length; I1, I2 by passage annotations such as `contrastive-stress` or `yes-no-question`).

The core's `detectErrors` runs every detector over a stored Attempt. Phoneme items read Azure's phoneme list per word (in scripted mode, the expected pronunciation); Azure gives no stress, so it is borrowed from the lexicon when one is passed, or guessed (only the indicative aspiration rule depends on it). Skipped and inserted words hold no opportunities. `insertionsAfter` cannot be seen in a scripted result yet (Azure lists only expected phonemes). Indicative items use the signals a stored Attempt holds: `reduced-vowel-quality`, `nbest-substitution` (a full vowel in a weak form), `unexpected-break` (without its confidence), and the Attempt-wide `prosody-score`, `fluency-score` and `monotone`, which an item uses only when none of its own signals apply. `syllable-score`, `vowel-duration-ratio`, `self-assessment` and `claude-comment` are not in a stored Attempt and are not read yet. Utterance items with only passage annotations (I1, I2) get opportunities only from Attempts that carry the read chunk's `annotations` (the diagnosis sends them with each chunk).

Only natural speech (diagnoses and Free Practice) feeds the Error Profile: the state keeps each day's item counts from those Attempts, and `errorProfile` adds up the last 28 days. A new catalogue version makes the stored state unreadable, so it is rebuilt from the records.

An item with `"measure": "indicative"` is an Indicative Measure: its errors, read from the `signals` (ProsodyScore, the Monotone flag, UnexpectedBreak, self-assessment, a Claude comment and so on), are shown but left out of hard progress metrics. Only a `phoneme` detector can be `hard`.

## Diagnostic Passage

The Diagnostic Passage is read chunk by chunk (one recording each, a sentence or two). Each chunk may carry `annotations` for the prosodic items, each naming the words it sits on (`at`, which must be words of the chunk): `nuclear-stress` and `contrastive-stress` (I1), `yes-no-question`, `wh-question` and `list` (I2).

The core's `passageCoverage` counts opportunities per catalogue item the way the detectors find them: phonemes from the lexicon's first pronunciation of each word, words of two or more syllables, weak-form words not at the end of a sentence, word pairs within a phrase, sentences of five words or more, and annotations. `diagnosticPassageProblems` lists every item below 3 opportunities and every word the lexicon lacks; a test runs it on the shipped passage. The same check will run on every Fresh Passage.

**A new passage version starts a new Baseline.** Results on different texts are never compared, so every diagnosis stores the passage version it was read with, and the first two diagnoses on a new version form the new Baseline. Change the text only by adding `diagnostic-passage.v2.json`, never by editing a released version.

## Grammar Catalogue

Each item has a `clarity` and a `frequency` (high, medium, low); its `priority` must follow from the two (`grammarPriority`: 3/2/1 multiplied; 9 high, 6 medium-high, 4 medium, 3 low-medium, less low), and items must be in priority order. The `explanation` is in Polish, shown when a Grammar Target starts; everything else, including examples and exercise text, is in English. `opportunity` says where the item applies, for the model that analyses transcripts. Codes are `GR` plus a number and never change meaning. Sources are numbers into the file's `references`, which repeat the source list of `docs/research/39-grammar-catalogue.md`; a reference no item cites (such as an unread background source) is allowed.

`patterns` say how exercise items are made for each rung of the Grammar Ladder (recognise, correct, say, use); every item covers all four.

| Kind | Rungs | Sample |
| --- | --- | --- |
| `choice` | recognise | `prompt` with one gap `___`, an `answer` from the pattern's `options` (`—` means no word) |
| `gap` | recognise, correct | `prompt` with one gap, an `answer` (from `options` if the pattern has them) |
| `correct` | correct, say | a wrong `prompt` and its corrected `answer` |
| `transform` | correct, say | a `prompt`, a `cue` to use and the `answer` |
| `prompt` | use | a free-response `prompt`, no answer |

`accept` lists other correct answers; `guidance` tells the generating model what to vary. Answers are matched exactly as written, with straight apostrophes (`haven't`); the scorer should normalise case, spaces and curly quotes from phone keyboards before comparing. The core's `exerciseItemProblems` checks an item against its pattern: it runs on every sample when the catalogue loads, and on generated items before they are shown.

## Grammar Check

Each question names a `choice` or `gap` `pattern` of its catalogue item, which gives the instruction and, unless the question has its own `options`, the options. The core's `checkQuestions` asks the first question of every item, a second one for medium priority and up, and all 5 for the 5 most important items with a wrong answer. So the first two questions of an item should show its most typical error. Every question needs one answer that is right in both American and British English; list the others in `accept`.

## Range Catalogue

Each item is a `phrase` (code `RP` plus a number) or a `structure` (`RS` plus a number); codes never change meaning, and a dropped item's code is not used again. Its `priority` must follow from `usefulness` × `avoidance` (how likely a Polish speaker is to say something plainer), on the Grammar Catalogue's scale, and items must be in priority order. To drop an item, delete it from the file: nothing else depends on the number of items.

- `explanation` and `registerNote` are in Polish, shown on the item's card; the rest is in English.
- `cefr` is mostly B2 or C1 (research note 66 explains the B1 and C2 items), and `levelBasis` says where it was found: `english-grammar-profile`, `english-vocabulary-profile`, or `unconfirmed` for an estimate.
- `forms` (phrases only) are the wordings that count as a use. The core's `containsForm` looks for one as whole words within one sentence, ignoring case, punctuation and quote style; `…` stands for one to six words (`take … for granted`). A form must appear in one of the examples unless it has `"variant": true`.
- `fits` says where in a conversation the item fits, for the model that finds chances.
- `grammarCode` links to the Grammar Catalogue item that covers errors in the same form. The item waits while that one is an active Grammar Target, so link only when both are about the same form.

## Phrase Sets

A set (code `PS` plus a number) has exactly 5 items of one kind: `phrasal-verb` (item codes `PV…`) or `collocation` (`CO…`). Codes never change meaning. To drop an item, replace it with a new one under a new code.

- `phrase` is what to learn; `plainer` is what the Learner would probably say, shown as the prompt.
- `polish` (collocations only) is the Polish wording that leads to the typical mistake.
- `cefr` and `levelBasis` work as in the Range Catalogue, with A2 allowed.
- A phrase may not repeat a form in the Range Catalogue.

## Test List

What to try out by hand, ticked off in the app under **To test**. The list is part of the build, so new items appear with the deploy that brings the change they are about. Ticks are kept on the device by `number`.

- Add an item at the end of `items`, with the next `number` and today's date in `added`. If a merge brings two items with the same number, renumber the one that is not on `main` yet; loading fails until then.
- Never change or reuse the `number` of an item on `main`, and never delete an item: a ticked one is out of the way under "Done earlier".
- To have something tested again, e.g. after a fix, add a new item: the old one may already be ticked.
- `title` and `check` are in Polish; names of buttons and screens stay as they are in the app. `check` says what to do and which question to answer, in one to three sentences.

## The Gutenberg catalogue

The GitHub workflow **Gutenberg catalogue** builds the list from Project Gutenberg's own catalogue on the 2nd of every month and publishes it on the branch `gutenberg-catalogue`. The app reads it from there, so no release is needed. The first run, or one out of turn, is started by hand: GitHub → Actions → Gutenberg catalogue → Run workflow. GitHub stops scheduled runs after 60 days without activity in the repo; the same page has a button to turn them on again.

`gutenberg-catalogue.v1.json` here is the list the app falls back on when it cannot get the published one. It is from June 2025 (gutenbergr's data, CC0). To renew it, copy the file from the branch.

## Rebuilding the lexicon

After a change to `lexicon/supplement.json`, or to move to a newer CMU commit (update the pinned commit and SHA-256 in the script first):

```sh
curl -sSfLo /tmp/cmudict.dict \
  https://raw.githubusercontent.com/cmusphinx/cmudict/74790861f652b15e4ac49015a90074ad62a27690/cmudict.dict
node scripts/build-lexicon.mjs /tmp/cmudict.dict
```

The script refuses a dictionary whose SHA-256 differs from the pinned one. A test fails if the lexicon lacks any addition from the supplement, so a forgotten rebuild shows up in `npm test`.
