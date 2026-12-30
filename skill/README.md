# skill

The methodology, rubrics and prompts: one source for the app's prompts (used by the Worker) and for the Claude project on Pro. Prompts are versioned; every stored output records the prompt version that produced it.

`SKILL.md` is the guide for the Claude project on Pro: how it reads a Skills Audit report and the data repo, and how it helps to plan the next weeks. It points to the same rubrics and prompts as the app. Setup: section 10 of `docs/setup.md`.

## Rubrics

Each has its `version`, its `source` and a descriptor for every criterion and level from A2 to C2, in our own wording based on the CEFR Companion Volume.

| File | Used for |
| --- | --- |
| `rubrics/speaking.v1.json` | The three speaking tasks of a Skills Audit: fluency, vocabulary, grammar, interaction. Pronunciation comes from Azure's scores |
| `rubrics/writing.v1.json` | The writing task: content, communication, organisation, language |
| `rubrics/phonology.v1.json` | The three scales of phonological control in the report |
| `rubrics/probes.v1.json` | What the questions of the adaptive tests are like at each level |

## Prompts

| File | Used by | What it does |
| --- | --- | --- |
| `prompts/fresh-passage.v1.json` | Worker, `POST /passages/fresh` | Asks Haiku for a 60–80-word Fresh Passage with prosodic annotations; the core checks its coverage and the Worker retries up to 3 times |
| `prompts/feedback-tip.v1.json` | Worker, `POST /feedback` | Asks Haiku for a short tip in Polish on one recording (`recording`), or a comment on a whole Targeted Practice session with a verdict for the indicative promotion rule (`session`). Haiku gets Azure's scores as text, not audio |
| `prompts/conversation-partner.v4.json` | Worker, `POST /conversation/turn` | Haiku plays the partner in a scenario and writes one line per turn; it never teaches or corrects. Before the line it notes what the learner has told it and what is still open, so that it does not ask again and ends the talk when nothing is left (`ending`; an audit task sends `keepGoing` instead). `repunctuate` is added when the last utterance has a stop inside: Azure puts one at a pause, and the core takes the new punctuation only if every word is the same. With Conversation Openings (`openings`) it makes room for them: `phrases` (Focus Items and Phrase Set items) it does not say first, for a `grammar` point it asks what needs the form. `behaviours` has the lines for each partner behaviour of a Challenging Dialogue, and `interrupted` is added when the partner has just cut the learner off |
| `prompts/grammar-analysis.v1.json` | Worker, `POST /grammar/analyse` | Haiku marks every place in what the Learner said or wrote where a Grammar Catalogue item applies, right or wrong, quoting their words; the core drops quotes that are not in the text |
| `prompts/range-analysis.v2.json` | Worker, `POST /range/analyse` | Haiku marks where Focus Items, Acquired Items and queued structures fitted, were used or were tried in a conversation, which Phrase Set items were used correctly, and suggests up to 3 richer versions of the Learner's sentences; the core drops quotes that are not in the text |
| `prompts/grammar-items.v2.json` | Worker, `POST /grammar/items` | Haiku writes exercises for a Grammar Target from the patterns of its catalogue item, each with a line in Polish on why the answer is right; the core drops those that do not match their pattern. `spoken` is added for the rung where the sentence is said aloud |
| `prompts/grammar-questions.v1.json` | Worker, `POST /grammar/items` for the last rung | Haiku writes questions for free speech whose natural answer needs the trained form |
| `prompts/grammar-answer.v2.json` | Worker, `POST /grammar/answer` | Haiku judges an answer that is not one of the expected ones, with feedback in Polish. `spoken` is added when the answer is a transcript |
| `prompts/phrase-check.v1.json` | Worker, `POST /phrases/check` | Haiku checks how a Phrase Set item is used in a spoken sentence (`correct`, `almost`, `missing`), puts the sentence right and says in Polish what was wrong; the core drops an answer about another item and sets the FSRS grade |
| `prompts/register-comment.v1.json` | Worker, `POST /register/comment` | Haiku says how the tone of one message comes across to a friend, a colleague and a client (`too-direct`, `too-stiff`, `fits`), in Polish, with a natural version of each; tone only, no score |
| `prompts/word-guess.v1.json` | Worker, `POST /words/guess` | Haiku guesses a word from its spoken explanation. It is not told the word, and words that were not allowed are left out |
| `prompts/word-translation.v1.json` | Worker, `POST /reading/translate` | Haiku says what a tapped word means in its sentence, in Polish, as the expression it belongs to there |
| `prompts/sentence-translation.v1.json` | Worker, `POST /reading/translate/sentence` | Haiku translates one whole sentence into natural Polish, using the text around it, with a short note on its hardest expression |
| `prompts/comprehension-questions.v1.json` | Worker, `POST /reading/questions` | Haiku writes 3 questions about the text just read, each with a right answer and 3 wrong ones; the core puts them in random order |
| `prompts/comprehension-answers.v1.json` | Worker, `POST /reading/checks` | Haiku marks typed or spoken answers for understanding only, with feedback in Polish |
| `prompts/scenario-writer.v1.json` | Worker, `POST /scenarios` and `POST /scenarios/suggestions` | Haiku writes a conversation scenario from the Learner's own topic (`topic`), or new ones that fit their Targets and differ from what they have had (`suggestions`) |
| `prompts/audit-items.v1.json` | Worker, `POST /audits/:id/probes` | Haiku writes a set of questions for an adaptive test at one CEFR level: a text with questions for listening and reading, gaps for grammar and vocabulary |
| `prompts/audit-check.v1.json` | Worker, `POST /audits/:id/probes` | Haiku answers those questions without the key; the core keeps only the ones with exactly one right option, the same as in the key |
| `prompts/audit-speaking.v1.json` | Worker, `POST /audits/:id/speaking` | Sonnet judges a speaking task by the rubric, with a comment in Polish and quotes from the transcript |
| `prompts/audit-writing.v1.json` | Worker, `POST /audits/:id/writing` | Sonnet judges the writing task by the rubric and corrects its errors |
| `prompts/audit-report.v1.json` | Worker, `POST /audits/:id/report` | Sonnet writes the report in Polish from the levels and numbers the core counted, and picks the new Targets and threshold changes from the lists it is given |

A prompt file holds its `version`, the `model` it is written for, a `system` prompt and its instructions. Changing what a prompt asks for is a new version (a new file); every stored output records the version that produced it.
