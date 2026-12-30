# Spec: Pronunciation trainer

Status: draft for review (2026-12-17); Range practice added 2026-12-22. Source: the closed planning map (issue #1) and its tickets #2–#14. Vocabulary: `GLOSSARY.md`. Architecture: ADR 0001.

## Problem Statement

Łukasz speaks English at about B2/C1 and uses it mostly in IT meetings. His pronunciation carries typical Polish errors (missing aspiration, final devoicing, merged vowels, words learned "from spelling", stress shifted left) that make him harder to understand. General courses do not target these errors, do not measure them at the phoneme level, and give no evidence that practice is helping. Existing placement tests cannot be embedded, and Claude alone cannot hear audio. He has little time, works on a phone and a computer, wants minimal maintenance, and has a budget of about 50 PLN a month.

## Solution

A personal tool for one **Learner**, aimed at **Intelligibility**, not at a native accent.

- A **Pronunciation Diagnosis** (the first slice to build) measures the Learner against a fixed **Error Catalogue** of typical Polish errors, using Azure Pronunciation Assessment, and produces an **Error Profile**. Two diagnoses on different days form the **Baseline**; after that a diagnosis runs every 4 weeks.
- From the Error Profile the tool picks 2–3 **Targets**. **Targeted Practice** moves each Target up the **Exercise Ladder** (minimal pairs, reading aloud, shadowing, free response). **Free Practice** (conversations with Claude as a partner, reading aloud, shadowing) feeds the Error Profile.
- One "Start" button builds a daily session from the active Targets, due reviews and the time available, mixing three modes: a daily plan, quick card rounds and conversation first. Each mode can also be picked by hand.
- Targets that climb the whole ladder become **Consolidating Targets** and then **Mastered Targets**, checked at growing intervals by **Target Checks**. The **Word List** and the **Vocabulary List** are reviewed with FSRS.
- **Grammar practice** works the same way for typical Polish grammar errors: a **Grammar Catalogue**, a **Grammar Profile** built from what the Learner actually says and writes, and 1–2 **Grammar Targets** that climb the **Grammar Ladder** (recognise, correct, say, use freely). Grammar is a step of the daily plan and of "Start", next to pronunciation, which stays the main focus.
- **Range practice** widens the English the Learner already speaks correctly but plainly: a **Range Catalogue** of B2/C1 phrases (*back and forth*, *here and there*) and structures (*would have*, mixed conditionals, past modals). **Focus Items** are carried into conversations at a **Range Pace** that follows the Learner (two at once to begin with, up to six), and after each conversation Claude shows where they would have fitted the Learner's own sentences. Grammar practice fixes errors; Range practice works on what the Learner avoids. What does not fit a list of Focus Items has its own exercises: **Phrase Sets** (phrasal verbs and collocations), **Three Ways** (register), **Retelling** (fluency) and **Without the Word** (rephrasing). Conversations are where all of it comes together: the partner makes room for whatever was practised lately, a **Challenging Dialogue** adds pressure, and a **Second Take** repeats a conversation after feedback.
- A **Skills Audit** about every 3 months (the first one is the **Placement Test**) gives a CEFR level for seven skills, a report, new Targets and a verdict on the **Effectiveness Criterion**.
- A **Reading Room** for English books with audio, word translation, reading aloud and a **Comprehension Check**.

The app is a PWA on GitHub Pages; a Cloudflare Worker behind Cloudflare Access holds every key, talks to Azure, Claude and GitHub, and writes all personal data as JSON into a private data repo. Claude works in two places: Haiku 5.5 and Sonnet 5.5 through the Worker, and a Claude project on Pro that reads the data repo for the learning plan.

**Language.** The app's interface (labels, buttons, screens) is in English. Tips, explanations and reports written by Claude (Haiku feedback, Sonnet's audit report, articulation advice) are in Polish, because comparisons with Polish sounds are clearer in Polish. All practice material is in English. All UI strings live in one place, so a later switch is cheap.

## User Stories

### Access and devices

1. As the Learner, I want to sign in once with Cloudflare Access (Google or an email code), so that only I can use the tool and its paid APIs.
2. As the Learner, I want to use the same tool on my phone and my computer, so that I can practise wherever I am.
3. As the Learner, I want my history to be the same on both devices, so that a session on the phone counts when I later open the computer.
4. As the Learner, I want to install the app on my phone's home screen, so that it opens like a native app.
5. As the Learner, I want the app to ask for the microphone once and explain why, so that recording works without surprises.
6. As the Learner, I want to see clearly when the Worker or Azure is unreachable, so that I know a recording was not scored rather than silently lost.
7. As the Learner, I want to see how much of the free 5 h of Azure scoring I have used this month, so that I do not hit the limit unexpectedly.
8. As the Learner, I want the Worker to refuse requests beyond a daily limit of about 3× normal use, so that a bug or a leaked session cannot run up costs.

### Pronunciation Diagnosis

9. As the Learner, I want to start a Pronunciation Diagnosis from the home screen, so that I can create my first Error Profile.
10. As the Learner, I want the diagnosis to take about 10 minutes, so that I can fit it into a normal day.
11. As the Learner, I want to read the Diagnostic Passage aloud in short chunks, so that one stumble does not force me to repeat the whole text.
12. As the Learner, I want to re-record a chunk before it is submitted, so that a cough or an interruption does not distort the result.
13. As the Learner, I want to read a Fresh Passage I have never seen, so that the result is not just familiarity with the Diagnostic Passage.
14. As the Learner, I want to say the Word List items (all of them except the words only for reviews in the first diagnosis, my Targets' words in later ones), so that words learned "from spelling" are measured too.
15. As the Learner, I want to speak freely for 1–2 minutes on a topic the tool gives me, so that my natural speech is measured, not only my reading.
16. As the Learner, I want to answer two short questions (how often people ask me to repeat; my confidence from 1 to 5), so that a signal from real life is tracked next to the scores.
17. As the Learner, I want to pause a diagnosis and continue later the same day, so that an interruption does not waste the parts I already recorded.
18. As the Learner, I want to see my Error Profile right after the diagnosis, ordered by priority × how often I make each error, so that I know what matters most.
19. As the Learner, I want each profile item explained in Polish with an example of what I said and what was expected, so that I understand the error.
20. As the Learner, I want items the engine cannot measure reliably (word stress, intonation, aspiration, rhythm, linking) shown separately and marked as indicative, so that I do not over-trust them.
21. As the Learner, I want the tool to ask for a second diagnosis on a different day after the first, so that a Baseline with a noise level exists.
22. As the Learner, I want a reminder when the 4-weekly diagnosis is due, so that the trend has regular points.
23. As the Learner, I want to see the trend of my Error Profile across diagnoses, with changes smaller than the Baseline noise shown as "no change", so that I do not read noise as progress.
24. As the Learner, I want an independent check of my Fresh Passage with Whisper (word error rate), so that progress is not measured only by the engine I train against.
25. As the Learner, I want my recordings deleted after scoring, so that no voice data piles up.
26. As the Learner, I want the Fresh Passage recordings of the Baseline diagnosis and of the 6-month diagnosis kept until a human rates them or I opt out, so that an optional blind human rating is possible.
27. As the Learner, I want to approve the Diagnostic Passage before it is used, so that the fixed text is one I accept.
28. As the Learner, I want a change of the Diagnostic Passage to start a new Baseline, so that results on different texts are never compared.

### Targets and Targeted Practice

29. As the Learner, I want the tool to pick 2–3 active Targets from my Error Profile automatically, so that I do not have to plan.
30. As the Learner, I want at most one of the active Targets to be one with an Indicative Measure, so that most of my practice is measured hard.
31. As the Learner, I want to see each active Target, its rung on the Exercise Ladder and my score against the threshold, so that I know how close I am to moving up.
32. As the Learner, I want minimal-pair cards for a Target, with a model General American voice, so that I can hear and produce the contrast.
33. As the Learner, I want reading-aloud sentences full of my Target, so that I practise it in context.
34. As the Learner, I want shadowing: listen to a model sentence, then say it at the same time or right after, so that I practise rhythm and the sound together.
35. As the Learner, I want a free-response prompt that invites the Target (e.g. "describe your last deploy"), so that the Target reaches spontaneous speech.
36. As the Learner, I want a Target to move up a rung when its average phoneme score is at least 80 in two consecutive sessions, so that promotion is earned and stable.
37. As the Learner, I want an indicative Target to move up after two sessions with "good" self-assessment, an agreeing Claude comment and a supporting indicator, so that unmeasured Targets can still progress.
38. As the Learner, I want a Target that finishes the ladder to leave the active set and the next one to come in from my profile, so that I keep working on what matters.

### Feedback

39. As the Learner, I want a score per word and per phoneme right after each recording, with weak phonemes highlighted, so that I see exactly what went wrong.
40. As the Learner, I want a short tip in Polish from Claude after an exercise, so that I know how to fix the sound.
41. As the Learner, I want to hear the model pronunciation of a word again, also slowed down, so that I can compare.
42. As the Learner, I want links to the word in real recordings (PlayPhrase and YouGlish, US accent) with the feedback, so that I hear it in natural speech.
43. As the Learner, I want "Repeat" and "Next" after each card, so that I control the pace.
44. As the Learner, I want feedback details behind a "Why?" button in quick rounds, so that the round stays fast.

### Session modes

45. As the Learner, I want one "Start" button that builds a session for me, mixing a warm-up card round, my Targets on their rungs, due reviews and a short conversation, so that I can practise without decisions.
46. As the Learner, I want to tell "Start" how much time I have, including an "I have 5 min" shortcut, so that the session fits my day.
47. As the Learner, I want to skip any step of the daily plan, so that I can drop what does not fit today.
48. As the Learner, I want quick card rounds: one tap records, it scores and auto-advances, so that I can practise in spare minutes.
49. As the Learner, I want a card below 80 to come back 3 cards later, so that I retry while the correction is fresh.
50. As the Learner, I want to stop a quick round at any time and have every card count, so that short rounds are not wasted.
51. As the Learner, I want a conversation-first mode with a work scenario (stand-up, defending a decision, small talk) and Claude as the partner, so that I practise speaking in situations I really face.
52. As the Learner, I want every utterance in a conversation scored and weak words underlined in the transcript, so that I see my errors in free speech.
53. As the Learner, I want to tap an underlined word to open a mini-exercise on its minimal pair, so that I can fix it on the spot.
54. As the Learner, I want the words caught in a conversation to go into a round at the end, so that I practise them before I forget.
55. As the Learner, I want the partner's lines spoken aloud in a General American voice, so that conversations also train listening.
56. As the Learner, I want a listening mode where the partner's text is hidden until I reveal it, with replay and slower replay, so that I train comprehension.
57. As the Learner, I want to pick a mode by hand, so that I can choose a conversation or a quick round when I feel like it.
58. As the Learner, I want all modes to count towards the same Targets and Error Profile, so that the choice of mode never loses progress.

### Reviews and progress

59. As the Learner, I want a Consolidating Target checked after 1, 2, 4 and 8 weeks with 2 minimal-pair cards and 1 sentence, so that I know it stuck.
60. As the Learner, I want a failed check (score below 80) to send the Target back to the active set at the reading-aloud rung, ahead of new Targets, so that forgotten errors are fixed first.
61. As the Learner, I want a Target that passes its 8-week check to become a Mastered Target, so that I see real completion.
62. As the Learner, I want one Mastered Target (the least recently checked) checked once a week, so that mastered errors do not creep back.
63. As the Learner, I want a failed mastered check to move the Target back to consolidating, and two fails in a row back to active, so that the response matches how much was lost.
64. As the Learner, I want a Consolidating Target's check brought forward when its error rises in Free Practice, so that a relapse is caught early.
65. As the Learner, I want Word List cards scheduled with FSRS, graded by the Azure score (80+ good, 60–79 hard, below 60 again), so that I review each word when I am about to forget it.
66. As the Learner, I want to add my own words to the Word List with a tag (IT, everyday), so that the list follows my real vocabulary.
67. As the Learner, I want a "Start" session to hold at most 15 word cards and 2 Target Checks, with the rest moved to the next day (most overdue first), so that sessions stay short.
68. As the Learner, I want more reviews available by hand in quick rounds, so that I can catch up when I have time.
69. As the Learner, I want a backlog after a break spread over several days, and after more than 7 days off a short check of my active Targets at their rung, so that returning is not overwhelming.
70. As the Learner, I want a progress screen with my active Targets, the Error Profile trend from diagnoses, my CEFR levels, reviews due today and my day streak, so that I see where I stand.
71. As the Learner, I want a day to count for the streak after one card round or 5 minutes of any exercise (the Reading Room too), with one day off a week not breaking it, so that the streak is motivating, not punishing.
72. As the Learner, I want no points or badges, so that the focus stays on real change.
73. As the Learner, I want the promotion threshold of 80 recalibrated from my data (Targets stuck over 2 weeks, failed checks), possibly per catalogue item, with me deciding, so that the threshold fits my voice and the engine.

### Skills Audit and Placement Test

74. As the Learner, I want a full Skills Audit at the start and about every 3 months, so that I know my level in all seven skills.
75. As the Learner, I want the audit split into three parts of at most 25–30 minutes, done within one week, so that it fits around work.
76. As the Learner, I want Part A (Pronunciation Diagnosis + speaking) always first, so that pronunciation and speaking get my freshest attention.
77. As the Learner, I want speaking measured only in tasks with a partner (an IT presentation with questions, an everyday role-play, a discussion defending an opinion), 3–4 minutes each, so that the audit reflects real conversation.
78. As the Learner, I want speaking scored with a rubric built on IELTS and Cambridge criteria (fluency, vocabulary, grammar, pronunciation, interaction), so that the level is grounded in recognised scales.
79. As the Learner, I want Part B (listening + reading) and Part C (grammar + vocabulary + writing) as short adaptive probes of 8–10 minutes that start at B2, so that the other skills are covered without a long test.
80. As the Learner, I want vocabulary measured with the Vocabulary Size Test at my first audit, so that my vocabulary level has a recognised basis. (Taken on its own site and entered by hand; see Implementation Decisions.)
81. As the Learner, I want a writing task that fits my work (an email or a meeting note), so that writing is judged on realistic text.
82. As the Learner, I want to enter my EF SET result by hand at the start (and at most once a year or when it differs a lot from the estimate), so that our estimate is checked against an external test.
83. As the Learner, I want a report in Polish with a CEFR level and confidence per skill, the three Phonological control subscales, the Error Profile and 2–3 new Targets, so that I know where I am and what comes next.
84. As the Learner, I want the new Targets from the report to reach the app's queue automatically, so that practice changes without manual steps.
85. As the Learner, I want weak skills the app does not train (reading, listening, vocabulary, writing) shown in the report with suggestions (Pro or external sources), and a weak grammar result turned into Grammar Targets, so that every weakness has a next step.
86. As the Learner, I want the report to give a verdict on the Effectiveness Criterion after 3 and 6 months, so that I know whether the tool works.
87. As the Learner, I want to discuss the report and my learning plan in a Claude project on Pro that reads the data repo, so that I can plan in a conversation.
88. As the Learner, I want Reading Room statistics in the report marked as indicative, so that reading is visible but not graded.

### Reading Room

89. As the Learner, I want to search open catalogues (Standard Ebooks, Gutenberg, LibriVox) and import my own EPUBs, so that I can read books I choose.
90. As the Learner, I want a rough difficulty tag on each book, so that I can pick a fitting one.
91. As the Learner, I want each chapter read to me in a General American voice with the current word highlighted, so that I can read and listen at once.
92. As the Learner, I want to switch to a LibriVox narrator where one exists, so that I can hear a human reader.
93. As the Learner, I want to tap a word for its in-context translation, IPA and playback, or for the translation of its whole sentence, so that I understand it without leaving the book.
94. As the Learner, I want "Practise meaning" and "Practise pronunciation" buttons on a tapped word, and "Practise this sentence" on its sentence, so that I choose what joins which list; nothing is added automatically.
95. As the Learner, I want to read a paragraph aloud and have it scored, counting as Free Practice, so that reading feeds my Error Profile.
96. As the Learner, I want the words Azure scored weakly in a paragraph offered for the Word List, so that I can practise them.
97. As the Learner, I want to shadow sentences from the audiobook, so that I practise rhythm with real text.
98. As the Learner, I want a Comprehension Check of 3 short questions after a chapter (or about 20 minutes), answered in writing, by choice or aloud, and skippable, so that I check understanding without pressure.
99. As the Learner, I want Vocabulary List cards with a sentence from the book (the meaning of one word in it, or of the whole sentence), recall then reveal, and three self-assessment buttons (plus an optional unscored "Say it"), so that I retain meanings.
100. As the Learner, I want reading time, words read and Comprehension Check results tracked, so that I see my reading habit.
101. As the Learner, I want the daily plan to sometimes add one paragraph aloud or a shadowing from my current book, so that reading and practice connect.

### Maintenance, security and operations (Łukasz as owner)

102. As the owner, I want every secret to live only in Worker secrets or a git-ignored local file, so that nothing secret is ever in the public repo.
103. As the owner, I want least-privilege keys (a fine-grained GitHub token for the data repo only, a separate Anthropic workspace with a spend limit, Azure F0, a Cloudflare token for this Worker only), so that a leak has a small blast radius.
104. As the owner, I want a reminder 2 weeks before the GitHub token expires and a yearly rotation of all keys, so that nothing breaks silently.
105. As the owner, I want the Worker to verify the Access JWT and my email on every request, with the Worker's `workers.dev` address behind Access and preview URLs disabled, and CORS limited to the PWA's origin, so that the API is not reachable around Access.
106. As the owner, I want step-by-step setup guides for every account (Cloudflare, Access, Azure, Anthropic, GitHub token, Pro project), so that I can do my part without research.
107. As the owner, I want tests and deploys to run locally with npm scripts when GitHub Actions are unavailable, so that the tool never depends on CI.
108. As the owner, I want the catalogue, word lists, passages and prompts stored as data in the repo, so that content changes do not need code changes.
109. As the owner, I want every data record to carry a learner id and a schema version, so that a move to a database or to more learners stays possible.
110. As the owner, I want one PR per build ticket, reviewed by Claude before I merge, so that I review small changes.

### Grammar practice

111. As the Learner, I want a short grammar check (about 5 minutes of closed items) when grammar practice starts, so that I get a first Grammar Profile without waiting for an audit.
112. As the Learner, I want the grammar errors in my free speech (diagnosis free response, conversations, free-response rungs) and in my written answers caught and mapped to the Grammar Catalogue, so that my Grammar Profile reflects how I really speak.
113. As the Learner, I want to see my Grammar Profile ordered by priority × frequency, with an example sentence of mine and its corrected form, so that I know which errors matter.
114. As the Learner, I want 1–2 active Grammar Targets picked automatically, in addition to my pronunciation Targets, so that grammar gets steady but limited time.
115. As the Learner, I want a short explanation in Polish when a Grammar Target starts, with contrasting English examples, so that I understand the rule before drilling it.
116. As the Learner, I want rung 1 of the Grammar Ladder to ask me to pick the correct form in short IT or everyday sentences, so that I learn to recognise it.
117. As the Learner, I want rung 2 to ask me to correct or transform sentences in writing, so that I produce the form myself.
118. As the Learner, I want rung 3 to ask me to say the corrected sentence aloud, checked from the transcript, so that the form moves into speech (and the pronunciation is scored as a bonus).
119. As the Learner, I want rung 4 to be a free-response prompt or a short conversation that needs the structure, so that I use it spontaneously.
120. As the Learner, I want a Grammar Target to move up a rung after at least 80% correct in two consecutive sessions, so that promotion works like pronunciation.
121. As the Learner, I want a short feedback line in Polish on each wrong answer, so that I see why it was wrong.
122. As the Learner, I want finished Grammar Targets to become consolidating and mastered with the same Target Checks as pronunciation Targets, so that grammar I learned does not fade.
123. As the Learner, I want the daily plan and "Start" to include a grammar step of a few minutes (about 15–20% of the session), which I can skip, so that grammar fits into my routine without crowding out pronunciation.
124. As the Learner, I want grammar errors caught in a conversation offered as a mini-exercise at the end, so that I fix them while they are fresh.
125. As the Learner, I want the Grammar Profile trend on the progress screen, so that I see whether my grammar errors are dropping.
126. As the Learner, I want the audit's grammar probe and the grammar score in the speaking rubric to update my Grammar Profile, so that the audit and practice use one picture of my grammar.

### Range practice (richer phrases and structures)

127. As the Learner, I want a catalogue of B2/C1 phrases and structures worth using at work and in everyday talk, so that I have something concrete to reach for beyond the plain English I already use.
128. As the Learner, I want Focus Items picked for me, phrases and structures in balance, so that I widen my language without planning.
129. As the Learner, I want to swap a Focus Item I do not find useful, so that I only practise language I would really use.
130. As the Learner, I want a short card for a new Focus Item with its meaning and use explained in Polish, natural English examples with audio, and a note on register, so that I know when it fits and when it sounds odd.
131. As the Learner, I want to say 2–3 sentences of my own with the Focus Item before I take it into a conversation, so that the first try is not under pressure.
132. As the Learner, I want my Focus Items visible during a conversation, with a way to hide them, so that I remember them at first and can later try without help.
133. As the Learner, I want the partner to steer the conversation so that a Focus Item fits naturally, without saying the item first or telling me to use it, so that the use is mine.
134. As the Learner, I want to see after a conversation up to 3 of my own sentences where a Focus Item would have fitted, each with the richer version and one line in Polish on what it changes, so that I learn from what I really wanted to say.
135. As the Learner, I want to be told plainly when nothing would have fitted, so that I do not learn to force phrases in.
136. As the Learner, I want to say a suggested version aloud, so that it moves from the screen into my speech (with pronunciation scored as a bonus).
137. As the Learner, I want a try with a wrong form shown with its correction and never counted against me, so that I am not punished for reaching for harder language.
138. As the Learner, I want a Focus Item to become an Acquired Item once I have used it correctly in conversations on 2 different days, so that one lucky use does not finish it.
139. As the Learner, I want a Focus Item I have not acquired after conversations on 4 different days that had room for it to go back to the queue, so that a stubborn item does not block new ones.
140. As the Learner, I want an Acquired Item I have had chances to use but have not used for 8 weeks to return to the queue, so that it does not quietly disappear.
141. As the Learner, I want structures I avoid (many chances, no uses) picked first, so that practice goes where my language is plainest.
142. As the Learner, I want the daily plan and "Start" to bring Focus Items into the conversation step rather than add a step, so that sessions stay short and pronunciation stays the main focus.
143. As the Learner, I want the progress screen to show my Focus Items and Acquired Items, each with my own sentence, so that I see my range grow.
144. As the Learner, I want the number of Focus Items to grow when I acquire them quickly and shrink when I do not get to use them, so that the pace fits me and not an average learner.
145. As the Learner, I want an Acquired Item replaced by the next one at once, so that I never wait for a new week.
146. As the Learner, I want to set the pace myself (more, fewer, or one extra item now), so that I can do more when I have the time.
147. As the Learner, I want to see my pace and why it changed, so that the change does not feel random.

### Phrase Sets, Three Ways and Retelling

148. As the Learner, I want phrasal verbs and collocations in sets of 5 around one topic, each shown as the plainer wording I would use and the more natural one, so that I learn what to replace.
149. As the Learner, I want to recall each one aloud in a sentence, with a check that I used it correctly, and to meet it again at growing intervals, so that it stays with me.
150. As the Learner, I want to choose how many new sets I take, with a suggested pace that depends on my backlog, so that I can go faster without drowning in reviews.
151. As the Learner, I want to say one message to a friend, a colleague and a client, and get a comment in Polish on the tone of each with a natural version, so that I learn to match my style to the person.
152. As the Learner, I want to tell a story again in less time, and once more about a week later, so that I speak more fluently.
153. As the Learner, I want to see my pace of speech and my pauses compared with my earlier tellings of the same story, so that I hear and see the change.
154. As the Learner, I want at most one of these exercises suggested in a session, after the conversation, and the rest available on demand, so that pronunciation stays the main focus.
155. As the Learner, I want to explain a word without saying it or its closest relatives while Claude guesses, so that a missing word does not stop me in a conversation.

### Everything in conversations

156. As the Learner, I want the partner to make room for what I practised lately (Focus Items, Phrase Set items, my Grammar Target), a few at a time, so that exercises turn into real speech.
157. As the Learner, I want a correct use of a Phrase Set item in a conversation to count as a review, so that I do not repeat what I already use.
158. As the Learner, I want dialogues where the partner cuts in, disagrees, asks for detail or misunderstands me, so that I learn to keep the floor and to rephrase.
159. As the Learner, I want scenarios for negotiating, refusing and complaining, so that I am ready for difficult talks.
160. As the Learner, I want to choose whether a dialogue is challenging, so that pressure comes when I want it.
161. As the Learner, I want to have the same conversation again after the feedback, so that I use the corrections at once.
162. As the Learner, I want the second take compared with the first (suggestions used, weak words, pace of speech), so that I see what the feedback changed.

### Scenarios

163. As the Learner, I want to describe my own topic (in English or Polish) and get a scenario made from it, so that I can rehearse a talk I really have ahead of me.
164. As the Learner, I want new scenarios suggested from my Targets and earlier conversations, so that the list does not run out or repeat itself.
165. As the Learner, I want to see which scenarios I have already talked through, and to remove a scenario Claude wrote that I do not want.

## Implementation Decisions

### Architecture (ADR 0001)

- **Modules**: one public monorepo with four parts: the **app** (PWA), the **worker** (Cloudflare Worker), the **skill** (methodology, rubrics and prompts, one source for the app's prompts and the Pro project), and **content** (catalogue, lists, passages, scenarios as data). A fifth part, the **core**, is a framework-free TypeScript package shared by app and worker; it holds all domain rules. Personal data lives only in the private `pronunciation-trainer-data` repo.
- **Stack**: TypeScript everywhere; Vite + Preact for the app; Wrangler for the Worker; Vitest for tests. Minimal dependencies. Allowed libraries: the Azure Speech SDK for the browser, an open-source FSRS library (e.g. ts-fsrs), an EPUB parser for the Reading Room.
- **Hosting**: app on GitHub Pages (`gh-pages` branch); Worker on its `workers.dev` address behind Cloudflare Access (a custom domain is optional), preview URLs disabled.
- **The Worker is the only API boundary.** The app never holds a long-lived key. All calls to Claude, GitHub and Workers AI go through the Worker; Azure is called from the browser with a short-lived token the Worker issues.

### Core (deep module, pure functions, no I/O)

The core owns the domain and is the main place logic lives. Its public interface, in prose:

- **Catalogue and content model**: load and validate the Error Catalogue, Word List, passages and exercise sets from content data.
- **Result interpretation**: take a raw Azure Pronunciation Assessment result plus the reference text (if any) and produce an **Attempt**: per-word and per-phoneme scores, and a list of **error occurrences and opportunities** per catalogue item. A catalogue item's detector decides when a phoneme result counts as an opportunity (the reference contains the item's sound in the right context) and as an error (score below 60, or NBest shows the item's typical substitution, e.g. /ɪ/ heard for /i/). Indicative items produce indicative signals only (Duration ratios, Monotone flag, UnexpectedBreak, ProsodyScore).
- **Error Profile**: from Attempts that come from natural speech (diagnoses and Free Practice) in the last 4 weeks, compute each item's frequency (errors / opportunities), with an item included only after at least about 10 opportunities. Order by catalogue priority × frequency. Targeted Practice Attempts never change the profile.
- **Baseline and noise**: from the two Baseline diagnoses compute, per item, the noise band; classify later changes as better, worse or no change.
- **Passage coverage**: given a passage and a pronunciation lexicon, count opportunities per catalogue item; used to check the Diagnostic Passage (every item at least 3 times) and every Fresh Passage.
- **Target lifecycle**: a state machine per Target (active with rung → consolidating with next check date → mastered with last check date; demotions as in the stories). Promotion: average phoneme score ≥ threshold (default 80, can be overridden per catalogue item) in two consecutive sessions; indicative rule as in story 37. Each check's interval counts from the day the last one was done, and is not stored but worked out. A check is brought forward when the error rate in natural speech since the last check is above that of the 4 weeks before it by more than chance (one standard error, at least one error), with about 10 opportunities on both sides; passing such an early check starts the same interval again, so mastery still takes a full 8 weeks. A Mastered Target that fails starts from the 1-week interval, so failing that check too makes it active. An indicative Target's check follows the rule of story 37; when the sound was not heard or Claude did not answer, the check stays due. After more than 7 days without a recording, the first day back starts with a **Return Check** of each active Target already practised: 3 cards on its rung (one topic on free response). A score below the threshold moves it back one rung; a pass changes nothing.
- **Target selection**: pick the next Targets from the profile by priority × frequency, at most 3 active, at most 1 indicative, demoted Targets first.
- **Scheduling**: Target Check dates (1, 2, 4, 8 weeks; weekly mastered check), FSRS for both word lists (Azure score mapped to grades for the Word List, self-assessment for the Vocabulary List), session limits (15 word cards, 2 checks), backlog spreading, and the "> 7 days off" rule. The limits are per day, so a second session does not add to them, and word reviews done by hand count. The first review of a word on a day is the one graded. Due words go before words never reviewed, the most overdue first. FSRS runs without its short-term steps: a forgotten word comes back within the round, and then the next day.
- **Session builder**: given state, due items and available minutes, produce an ordered session plan for "Start"; produce queues for quick rounds (a card below 80 returns 3 cards later, at most twice in a round). Quick round cards of a Target add up across rounds; as many as one practice session has count as one session, so no card is wasted and a single good card is not a whole session. A due Target Check takes a minute, from spare time or from the warm-up, never from a Target's step. Due words fill the warm-up before the Targets' cards, and spare time goes to them before the conversation gets longer. The grammar step takes 3 minutes and is there only when that is at most 20% of the session, so from 15 minutes up; at 15 it takes the place of the second Target. It is a due Target Check of a Grammar Target (at most one a day) or else a session of the active Grammar Target practised longest ago.
- **Streak and progress**: day counting (one round or 5 minutes of activity; one free day per week, Monday to Sunday; days in the Learner's own time zone) and the data behind the progress screen.
- **Effectiveness Criterion**: compute the 3-month (Target errors −30% vs Baseline) and 6-month (priority-weighted profile −20%, no Mastered Target above its baseline) conditions on Fresh Passage and free-speech data, plus the Whisper WER trend.

- **Grammar**: the Grammar Catalogue model, the Grammar Profile (errors / opportunities per item from free speech and written answers in the last 4 weeks, at least about 5 opportunities, ordered by priority × frequency), Grammar Target selection (at most 2 active), the Grammar Ladder and its promotion rule (≥ 80% correct in two consecutive sessions). A session of the first three rungs is a set of exercises. On rung 3 the corrected sentence is said aloud and checked from the transcript; Azure gets no reference text, so that it does not lean towards the right sentence, and the Learner sees what was heard and can say it again before it is checked. On rung 4 the Learner answers two questions in free speech, and the score is the share of right places among those where the trained form was needed; with fewer than 3 such places the session does not count. A Target that finishes the ladder becomes consolidating and frees its place for the next error. Grammar Targets reuse the Target lifecycle and Target Check schedule (after 1, 2, 4 and 8 weeks, then weekly; early when the error rate rises). A check is five sentences said aloud, passed with four right; a failed one brings the Target back on rung 2, or lets it wait until a place is free. There is no Return Check. The trend compares the share of errors in 4-week periods, for the last 24 weeks, and calls a change only what is more than chance. Grammar does not count towards the Effectiveness Criterion, which stays about pronunciation.

- **Range**: the Range Catalogue model and the **Range Profile** (per item: chances, correct uses and tries with a wrong form, from conversations, with the last date of each). It is separate from the Grammar Profile, because not using a structure is not an error.
  - *Pace*: the **Range Pace** is the number of Focus Items at once, from 1 to 6, starting at 2. Once a week, if there were conversations on at least 2 days, it goes up by 1 when at least half of the week's Focus Items were acquired, and down by 1 when none was used correctly although there were chances. The Learner can change it at any time, or take one extra item; the weekly rule then continues from the new value. "Half" is counted against the pace, so replacements for acquired items do not raise the bar, and a pace set by hand starts a new week. Thresholds are constants, to be checked against real use.
  - *Selection*: free places are filled at once, keeping phrases and structures in balance (at a pace of 2, one of each). Items with at least 3 chances and no correct use come first, then catalogue priority. An item whose related Grammar Catalogue item is an active Grammar Target waits until that Target leaves the active set, so the Learner does not get two views of the same form at once.
  - *In a conversation*: at most 3 Focus Items are shown and passed to the partner, those carried least recently first, so that the talk stays natural at a higher pace.
  - *Lifecycle*: queued → focus → acquired (correct use in conversations on 2 different days) or back to queued after being carried into conversations on 4 different days without being acquired; acquired → queued after 8 weeks with chances but no use. A swapped item goes to the end of the queue. No Exercise Ladder, no Target Checks, no FSRS.
  - *Chances*: places where the item would have fitted, correct uses included. A try with a wrong form is counted apart and is never a chance, so it cannot count against the Learner. An item that has just gone back to the queue waits its turn even if it is avoided.
  - *What counts*: only the Learner's own use in a conversation. The warm-up sentences (story 131) and repeating a suggestion aloud (story 136) do not count towards acquiring the item. A use with the Focus Items visible does count.
  - *Checking Haiku's output*: a use or suggestion is dropped when its quoted sentence is not in the transcript, or its item is not in the catalogue. For a phrase, a use must also match one of the forms listed with the item. At most 3 suggestions are kept.
  - Range does not count towards the Effectiveness Criterion.
- **Phrase Sets**: phrasal verbs and collocations in sets of 5, reviewed with FSRS like the word lists. The Learner says a sentence; Haiku checks whether the item is used correctly and the core turns that into the FSRS grade. A correct use is good; a slip in the phrase itself, or a correct use after a look at the first letters, is hard; another wording or "I don't remember" is again. Only the first try of a day is graded, and a missing phrase comes back once more in the same round. A new set is suggested when at most 10 reviews are due and every phrase taken has been said once; the Learner can take any set at any time. Seeing an item in a set does not make it a Focus Item.
- **Three Ways**: a situation from a list, said to a friend, a colleague and a client. Haiku comments on tone only (too direct, too stiff, fits), with one natural version for each. No score and no profile; only the date a situation was done is kept, so that the next one is new.
- **Retelling**: about 2 minutes, again at once in about 1.5 minutes, and once more a week later. The core compares speech rate and pauses from Azure's word timings between tellings of the same story: words a minute and pauses (half a second or longer) a minute, each against the first telling, where a difference of up to 5% counts as the same. A telling under 20 seconds is not kept. The second telling is offered within an hour of the first, the third from 7 days after it. Shown as a trend, never as a pass or fail.
- **Without the Word**: a card with a word and 3 words that are not allowed, 45 seconds to explain it. The core checks the transcript for the banned words and their inflected forms; Haiku guesses from the transcript, without being told the word and with every word that was not allowed left out. The result is guessed or not guessed, with one more natural way to say it, which is written on the card.
- **One suggestion per session**: after the conversation the plan suggests at most one of Phrase Sets, Three Ways, Retelling and Without the Word. A story whose third telling is due comes first; the others take turns, the one done longest ago first, and Phrase Sets only when phrases are due. Like Target Checks it takes spare time, then time from the warm-up, never from a Target, the grammar step or a check, so it appears from 15 minutes up in a full session. One that does not fit is passed over for the next.
- **Conversation Openings**: what the partner makes room for. At most 4 in one conversation, of which at most 3 Focus Items; the remaining places go to an active Grammar Target and to Phrase Set items already reviewed at least once, those due soonest first. When the Focus Items leave a single place, a phrase that is due takes it before the Grammar Target, so that phrases have a turn at a higher pace too. After the conversation the app looks for up to 20 reviewed Phrase Set items, those the partner made room for first. A correct use of a Phrase Set item is a good FSRS review; no use is not a failed one. Uses are checked like Range uses: the quoted sentence must be in the transcript.
- **Challenging Dialogue**: a scenario plus a partner behaviour (cuts in, disagrees, asks for detail, misunderstands). Turns alternate, so "cuts in" means a short time limit on the Learner's turn, after which the partner takes over. The limit is 20 seconds; the partner is told when it cut the Learner off, and what was said until then is scored as usual. Off by default. "Start" never picks a challenging behaviour or a scenario for negotiating, refusing or complaining.
- **Second Take**: the same scenario, openings and behaviour once more, at once or the next day. The core compares both takes: suggestions used, weak words, speech rate and pauses. A second take on the same day does not count as another day towards an Acquired Item. Only the latest conversation is offered again, for 48 hours, on any device. A pause is a gap of at least 0.5 s between two words of one turn; as takes differ in length, pauses are compared per minute, and with fewer than 10 words there is no pace.

The pronunciation lexicon for coverage and for mapping words to expected phonemes is the CMU Pronouncing Dictionary, converted once to Azure's en-US IPA symbols and stored in content. Prosodic items (sentence stress, intonation, linking) are covered by annotations stored with each passage (e.g. which sentences carry contrastive stress, which are yes/no or wh-questions); a Fresh Passage gets them from Haiku and the core checks they are present.

- **Skills Audit**: the parts and their one-week window, the adaptive tests, the levels with their confidence, and what the report may choose from.
  - A test starts at B2 and steps up at 75% right, down at 50% or less; it ends when the level is clear or after 3 sets (listening, reading) or 4 (grammar, vocabulary).
  - Judged skills (speaking, pronunciation, writing) never get high confidence. The levels made from Azure's scores use cut-offs that no data has confirmed yet.
  - Sonnet picks Targets and threshold changes only from lists the core works out, so it cannot invent one. The core works out every number and the Effectiveness Criterion.
  - The Vocabulary Size Test is not copied into the app, because no licence for it was found. The app links to it and stores the result; the level comes from the app's own vocabulary test.

### Worker API (contract)

All endpoints require a valid Access JWT for the owner's email; otherwise 403. All responses are JSON. Each endpoint has a daily limit (about 3× normal use) and returns 429 beyond it.

- `GET /session`: who is signed in, the learner id, Azure usage this month, today's limits left.
- `GET /claude/spend`: what Claude has cost this month, in total and by purpose (conversations, tips, scenarios, diagnosis texts, grammar, phrases in conversations, Phrase Sets, Three Ways, Without the Word, translations in books, questions about books).
- `POST /azure/token`: a 10-minute Azure Speech token and region, for scoring and TTS in the browser.
- `POST /attempts`: store one or more Attempts (scores, transcripts, metadata; never audio). With a `batchId` chosen by the app, a batch sent again is stored once. The Worker recomputes derived state through the core (profile, Targets, schedules) and stores it.
- `GET /state`: the current derived state (Error Profile, Targets, due reviews, progress, settings) for the app to render. While `state.recount` is there, each request also counts a little more of the state again (after a change of the Error Catalogue, or if the state was lost), so the app asks until it is gone.
- `POST /diagnoses` and `PATCH /diagnoses/:id`: start, update (resume) and complete a Pronunciation Diagnosis.
- `POST /passages/fresh`: generate a Fresh Passage with Haiku, check coverage with the core, retry up to 3 times, store it; never return a passage used before.
- `POST /whisper`: accept one Fresh Passage recording, transcribe it with Whisper on Workers AI, return the transcript and WER against the passage, and discard the audio (or store it in the data repo only for the two kept recordings).
- `POST /practice`: one finished Targeted Practice session of a Target; the core scores it and may move the Target up.
- `POST /practice/cards`: one scored quick round card of a Target, sent at once. The core adds the cards up until they make a session. `POST /practice/assessment` ends such a session for an indicative Target with the self-assessment and Claude's verdict.
- `POST /practice/checks`: one finished Target Check. The core scores it and moves the Target; only a check that is due counts, and one that gives no clear result changes nothing.
- `GET /words`: the Learner's own words, the removed ones and the review state of each word; the app works out what is due. `POST /words` (`{ word, tag }`) adds a word or brings back a removed one, `POST /words/remove` takes one out. `POST /words/reviews`: one scored Word List card; its Attempt is stored and FSRS sets when the word comes back.
- `POST /attempts/failed`: why a recording got no score (silence, other words, an Azure error), kept in `failures/` without audio.
- `POST /feedback`: a Polish tip from Haiku for one recording, or a comment on a finished Targeted Practice session with a verdict (did it go well) for the indicative rule of story 37. The tip is stored with its prompt version.
- `POST /conversation/turn`: the partner's next line (Haiku) for a scenario, given the history so far and, optionally, the Conversation Openings to make room for (`focusItems`, `phrases`, `grammar`), a partner `behaviour`, and whether the partner has just cut in (`interrupted`).
- `GET /grammar`: the Grammar Profile with its trend, the Grammar Targets (also consolidating and mastered ones, with due Target Checks) and the grammar step for "Start"; free places are filled on the way. `POST /grammar/check`: the answers of the Grammar Check, scored by the core. `POST /grammar/rebuild`: counts the profile again from the records.
- `POST /grammar/analyse`: Haiku finds grammar errors in a transcript or a written answer and maps each to a Grammar Catalogue item (with the learner's sentence and a corrected one); the core turns them into occurrences and opportunities. Opportunities come from Haiku marking the contexts where an item applies.
- `POST /grammar/items`: generate a session's exercises for a Grammar Target and rung (Haiku), each with a line in Polish on why the answer is right. The core checks them against the catalogue item's pattern and drops those that do not match; missing ones are asked for once more. For rung 4 it answers with two questions for free speech.
- `POST /grammar/answer`: Haiku's verdict, with feedback in Polish, on a typed answer, or the transcript of a spoken one, that is not one of the expected ones. Closed and expected answers are scored by the core.
- `POST /grammar/practice`: one finished session of a Grammar Target; the core scores it and may move the Target up. Answers typed on rung 2 count in the Grammar Profile as written answers; picking a form on rung 1 and saying a given sentence on rung 3 do not. A session of rung 4 is analysed by `POST /grammar/analyse` first, under the same id, and scored from that; the analysis is what counts in the profile.
- `POST /grammar/target-checks`: the answers of a due Target Check of a Grammar Target; the core scores it and moves the Target.
- `GET /scenarios`, `POST /scenarios` (`{ topic }`), `PATCH /scenarios/:id` (remove): the scenarios Claude wrote for the Learner. A conversation in one of them sends its text with each turn, so a turn never waits for the data repo.
- `POST /scenarios/suggestions`: Haiku tops up the suggestions to 3 that are neither tried nor removed. `POST /scenarios/talks`: a conversation held, counted once, with the Focus Items it carried.
- `GET /range`: the Range Pace with the reason it last changed, the Focus Items (new ones marked) and Acquired Items, each with the Learner's sentence from the last correct use, and which of them the next conversation carries. Every change below answers with the same.
- `POST /range/introduced`: the Learner has finished a new Focus Item's card.
- `POST /range/analyse`: given a finished conversation, Haiku marks chances, uses and tries with a wrong form for the Focus Items and Acquired Items, plus the structures still queued (chances and uses only, for selection), and suggests richer versions of the Learner's sentences for the Focus Items. The core checks the output and updates the Range Profile. It also finds the Phrase Set items used correctly, which count as reviews. The answer holds what to show the Learner: uses, tries with their correction, suggestions and phrases. With `take` (scenario, behaviour, pace, weak words) the conversation is kept in the range document for a Second Take, and `GET /range` offers it. The app sends the time the conversation ended, so one sent late counts on the day it was held. `POST /range/rebuild`: counts the Range Profile again from the records.
- `POST /range/swap`: put a Focus Item at the end of the queue and pick the next one.
- `POST /range/pace`: set the Range Pace or take one extra Focus Item now.
- `GET /phrases`: the Phrase Sets taken and the review state of each item; the app works out what is due. `POST /phrases/sets` (`{ code }`) takes a set. `POST /phrases/check`: Haiku checks a spoken sentence with a Phrase Set item; the core sets the FSRS grade. An empty sentence means the Learner did not remember, and Haiku is not asked.
- `GET /speaking`: the stories with the pace of each telling, and when each Three Ways situation and each word card was last done; the app works out what comes next. `POST /stories/tellings`: the pace of one telling (numbers only); the core decides which telling it is.
- `POST /register/comment`: Haiku comments on the tone of three versions of one message.
- `POST /words/guess`: Haiku guesses the word from the transcript of an explanation; the core says whether that is the word and which banned words were said. Both also remember the date; if that fails, the answer still comes.
- `GET /audit`: the Skills Audit in progress, when the next one is due, the latest levels and the results of outside tests. `POST /audits` starts one or goes on with it; `GET /audits/:id` reads one with its report.
- `POST /audits/:id/speaking` and `/writing`: one task, judged once by Sonnet against the rubric. `POST /audits/:id/probes` (`{ skill, stage }`): the next set of an adaptive test, written and checked by Haiku; `POST /audits/:id/answers`: its answers. A task that is not open (part A first, one week, nothing after the report) answers 409.
- `POST /audits/:id/report`: once every part is done, Sonnet's report. It is stored first and its Targets are queued after, so asking again after a failure only finishes the job.
- `POST /audits/external`: an EF SET or Vocabulary Size Test result entered by hand. `POST /thresholds` (`{ code, threshold }`): the Learner takes over a promotion threshold.
- `GET /reading/gutenberg/:id/epub`: passes a book's EPUB on from Project Gutenberg. The app searches for books itself, in a list that a GitHub workflow renews every month on the branch `gutenberg-catalogue`, or else in the one it carries (`content/gutenberg-catalogue.v1.json`).
- `GET /reading/books`: the library. `PUT /reading/books/:id` stores a book's text and `POST /reading/books` then adds it to the library; `GET /reading/books/:id` and `GET`/`PUT /reading/books/:id/audio/:chapter/:segment` pass books and audio on without reading them, because parsing a novel takes more than the 10 ms of CPU a request gets. The app checks them.
- `POST /reading/translate`: Haiku says what a tapped word means in its sentence, in Polish, as the expression it belongs to there; the IPA comes from the lexicon. Nothing is stored.
- `POST /reading/translate/sentence`: Haiku translates the whole sentence around a tapped word, given the text around it, with a short note in Polish on its hardest expression. Nothing is stored.
- `GET /vocabulary`: the Vocabulary List. `POST /vocabulary` adds a word with its sentence and meaning, or a whole sentence (`whole: true`) with its translation, `POST /vocabulary/remove` takes one out, `POST /vocabulary/reviews` takes the Learner's own grade (`forgot`, `hard`, `knew`), and FSRS sets when the word comes back.
- `GET /reading/progress`: the place in each book, reading time and words by day, and the results of checks. `POST /reading/progress`: what was read since the last report, counted once.
- `POST /reading/questions`: Haiku writes 3 questions about the text just read, each with 4 options. `POST /reading/checks`: the core marks chosen options and Haiku, in one call, the answers in the Learner's own words; the result is stored.
- `GET /reading/narrators` (`?title=&author=`) and `GET /reading/narrators/:id`: LibriVox recordings of a book, and one with its sections. `POST /reading/books/:id/narrator` (`{ recording, wanted }`) asks for sections to be matched to the text; `GET /reading/books/:id/narrator` says how far that is, and `GET /reading/books/:id/narrator/:chapter` gives a chapter's word times.

Adapters behind interfaces, each with an in-memory fake for tests: **Storage** (GitHub contents API on the data repo), **Llm** (Anthropic API: Haiku 5.5 `claude-haiku-5-5`, Sonnet 5.5 `claude-sonnet-5-5`), **Transcriber** (Workers AI Whisper), **SpeechTokens** (Azure STS). The scoring engine in the browser also sits behind a **Scorer** interface (Azure now; a local GOP engine possible later).

### Data repo (schema, in prose)

- Every record has `learnerId`, `schemaVersion`, `createdAt` and a stable id.
- Append-only records: Attempts (grouped by day), Claude's tips (grouped by day), diagnoses (with passage version, Fresh Passage id, practice answers, Whisper WER), Fresh Passages. One file per Skills Audit holds its tasks, answers and report, and `audits.json` lists them.
- Scenario library: one document with the scenarios Claude wrote (with prompt version) and the conversations held. It cannot be rebuilt, so it is never replaced when it does not read.
- Derived state: one current state document (profile, Targets, schedules, word-list cards, settings such as per-item thresholds), rewritten on each write; it can always be rebuilt from the append-only records with the core. The Grammar Profile's numbers are a second document (`grammar.json`), rebuilt from the grammar records and holding the last 24 weeks, so that saving Attempts does not cost more CPU time or conflict with it. Grammar Targets with their latest sessions are a third (`grammar-targets.json`); it cannot be rebuilt, so it is never replaced when it does not read. The Word List's reviews, own words and removed ones are a fourth (`words.json`), under the same rule. The days that count for the streak are a fifth (`practice-days.json`), also under it: the app reports them, because time without a recording is known only there. The speaking exercises are a sixth (`speaking.json`), also under it: stories with the pace of each telling and dates of the others, never what was said.
- Writes use the GitHub contents API with the file's SHA; on a conflict the Worker re-reads and retries once.
- Kept recordings: only the two Fresh Passage recordings for the optional human rating, deleted after rating or opt-out.
- Reading Room: imported books with generated chapter audio and word timestamps (`books/`), the reading log (`reading.json`: place in each book, time and words by day, Comprehension Checks) and the Vocabulary List (`vocabulary.json`). The last two cannot be rebuilt, so they are never replaced when they do not read.
- Narrator: `books/<id>/narrator/request.json` names a LibriVox recording and the sections to match. Writing it starts a job in the data repo (`scripts/narrator`): whisperX hears when each word is said, the core finds the words in the book, and the job writes word times by chapter. Introductions and disclaimers match nothing and drop out. The app plays the recording itself from archive.org.

### Scoring details

- Scripted exercises (passages, words, minimal pairs, sentences) use Azure with a reference text, IPA phonemes, NBest phonemes, prosody enabled, en-US.
- A minimal pair is also scored as a pair: a word heard as the other one (recognised twice, or Azure's best match for the sound that tells them apart is the other word's) scores 0, however high its own score. A pair with a word that was not heard has no score.
- Free speech (free response, conversation) uses Azure's unscripted mode; the transcript Azure recognises is the reference.
- Audio is streamed from the browser to Azure and is never sent to the Worker, except Fresh Passage audio for Whisper.
- Azure usage is counted from recording durations and shown against the 5 h F0 limit.
- Claude's cost is estimated from the tokens of each answer at list price (`core/src/claude-spend.ts`), counted per month and purpose in a Durable Object, and shown next to the Azure usage. The bill in the Claude Console is authoritative: an answer that timed out may be billed without being counted.

### Claude

- Haiku 5.5 via the Worker: feedback tips, conversation partner, Fresh Passages, probe items, translations, Comprehension Checks, Range analysis and suggestions. Tips are in Polish.
- Sonnet 5.5 via the Worker: the audit report (in Polish), new Targets, the Effectiveness Criterion verdict, threshold proposals.
- Prompts live in the skill module and are versioned; each stored output records which prompt version produced it.
- The Pro project gets the skill and a read-only connector to the data repo; it is used for the learning plan and loose voice practice, not for scoring.

### UI

- Interface strings in English, in one strings module. Claude's outputs in Polish.
- Mobile first; usable one-handed; works on desktop. Installable PWA; recording needs a network connection.
- The throwaway prototype for the session flow is the reference for the three modes (docs/prototypes/08-session-flow).
- Recording examples: PlayPhrase and YouGlish (accent=us) as links opening in a new tab; no embedding, downloading or caching of clips.

### Content (as data)

- Error Catalogue v1: the 20 items from research note 11 (G1–G13, A1, R1–R2, M1–M2, I1–I2) with priority, area, hard or indicative, minimal pairs and examples in Azure en-US IPA, and detector parameters.
- Word List v1: the 52 words from research note 11 (24 IT, 28 everyday) with GA IPA, typical error and catalogue codes.
- Diagnostic Passage v1: written by Claude, every catalogue item at least 3 times, approved by Łukasz, versioned; a new version starts a new Baseline.
- Grammar Catalogue v1: typical grammar errors of Polish speakers at B2/C1 (e.g. articles, present perfect vs past simple, continuous forms with stative verbs, question word order and auxiliaries, prepositions, countable vs uncountable nouns, conditionals, missing subjects, *since*/*for*), each with priority (impact on clarity × frequency among Poles), a Polish explanation, examples and patterns for exercise items. Written by Claude from literature on Polish learners' errors, in a research note like note 11.
- Range Catalogue v1: every phrase and structure found useful for moving from B2 to C1 in speech, with no fixed number, each with a CEFR level (mostly B2 or C1; B1 when a Polish speaker is likely to avoid the item in speech anyway, C2 for a few short common phrases such as *back and forth*) and where the level comes from, priority (usefulness in the Learner's work and everyday talk × how likely a Polish speaker is to avoid it), register, a Polish explanation, natural examples, the forms that count as a use (phrases), when it fits (for the model that finds chances), common misuse, and a link to a related Grammar Catalogue item if there is one. Written by Claude in a research note like note 39, using the English Grammar Profile and the English Vocabulary Profile for levels. Starting points from Łukasz: *here and there*, *back and forth*, conditionals (including mixed ones), tenses, modals (including past modals such as *should have*, *might have*) and *would*. It holds range, not errors: a form Polish speakers get wrong belongs to the Grammar Catalogue.
- Phrase Sets v1: phrasal verbs and collocations in sets of 5 around one topic, most useful first, with no fixed number. Each item has the plainer wording, a CEFR level and where it comes from, a Polish explanation, examples and a typical mistake; collocations also name the Polish wording behind it. No item repeats the Range Catalogue. Written by Claude in research note 73.
- Three Ways v1: 24 situations from work and everyday life, each with who the friend, the colleague and the client are. Retelling topics v1: 20 stories to tell, apart from the diagnosis topics, so that a diagnosis never gets a practised story. Guess cards v1 (Without the Word): 48 words, each with 3 banned words, their irregular forms and close relatives, other names that count as guessed, and a natural explanation that breaks no rule of its own card.
- Free-speech topics, conversation scenarios, exercise sets per item (minimal pairs, sentences, shadowing lines, free-response prompts).

### Build order (from ticket #14)

1. Pronunciation Diagnosis end to end (Access, recording, Azure, Fresh Passage, Whisper, data repo, profile view), then two Baseline diagnoses.
2. Targeted Practice.
3. Haiku feedback, conversation, TTS, "Start".
4. FSRS, Target Checks, progress screen.
5. Grammar practice (catalogue, profile, ladder, step in the daily plan).
6. Range practice (catalogue, Focus Items in conversations, suggestions, place in the daily plan, then Phrase Sets, Three Ways, Retelling and Without the Word; Challenging Dialogues and Second Takes need only conversations). It needs only conversations from stage 3, so it can start before grammar practice.
7. Skills Audit with Sonnet's report and the Pro skill.
8. Reading Room.

Each stage is usable on its own. Claude writes code, tests, content, prompts and the skill; Łukasz sets up accounts and secrets (with Claude's guides), creates the Pro project, approves the Diagnostic Passage and merges PRs.

### Security

- Secrets only via `wrangler secret` and a git-ignored `.dev.vars`; GitHub secret scanning with push protection on the public repo.
- The Worker verifies the Access JWT (signature, audience, owner's email) on every request.
- CORS allows only the PWA's origin.
- Daily per-endpoint limits in the Worker; Anthropic spend limit in Claude Console; Azure F0 hard limit.
- Dependabot for security alerts only.

## Testing Decisions

- **What makes a good test**: it exercises external behaviour through a public interface and survives refactors. No tests of private helpers, no snapshot tests of markup.
- **Seam 1, the core** (the main seam): tests call the core's public functions with realistic inputs. Fixtures include real Azure result JSON (recorded once from test utterances, with no audio stored) and synthetic results for edge cases. This covers result interpretation, the Error Profile, Baseline noise, coverage, the Target state machine, scheduling, the session builder, streaks and the Effectiveness Criterion.
- **Seam 2, the Worker API**: tests send HTTP requests to the Worker running in the Workers test environment (Vitest with the Cloudflare pool), with the adapters swapped for in-memory fakes. They check auth (missing or wrong JWT is 403), limits (429), CORS, and that writes produce the expected stored records and derived state.
- **App**: kept thin; a few component tests for the screens that hold logic beyond rendering core output (the recorder state, the diagnosis flow resume). A manual check on a real phone is part of every UI ticket's acceptance.
- **Live checks** (not in CI): a script that scores a few sample utterances against real Azure to confirm the result shape and the open questions from research note 11 (aspiration, weak forms, Duration).
- Grammar scoring that depends on Haiku is tested at the Worker seam with a fake Llm returning recorded outputs; the core's scoring of closed items and the Grammar Profile are tested at the core seam. Range works the same way: `/range/analyse` with a fake Llm at the Worker seam (including invented quotes and unknown items), selection and lifecycle at the core seam.
- **Prior art**: none yet; the first ticket sets up both seams with one test each.
- Tests run locally with `npm test`; CI runs the same command.

## Out of Scope

- More than one learner, accounts, sign-up (only the cheap doors: learner id in records, adapters).
- Monetisation and commercial use, including commercial licences for YouGlish and PlayPhrase.
- Languages other than English; accents other than General American as the model.
- Training reading, listening, vocabulary and writing in the app (the audit measures them; the report points elsewhere). The phrases of the Range Catalogue and the Phrase Sets are the exceptions, and only in speech.
- Offline scoring or a local scoring engine (plan B only, behind the Scorer interface).
- Embedding or caching clips from PlayPhrase, YouGlish or YouTube.
- Simplified book editions.
- Points, badges, leaderboards.
- Native mobile apps.

## Further Notes

- **Azure TTS on F0 (checked 2026-12-18, Azure pricing page)**: 0.5 million characters of neural voice a month free, a hard limit like the scoring hours. The Reading Room generates each chapter's audio once (in segments of about 1,500 characters, well under Azure's 10 minutes per request), stores it in the data repo and reuses it, so a typical novel chapter (15–30k characters) costs 3–6% of the month; the reader shows the share before generating.
- **To confirm at build time**: the current pronunciation-assessment price; whether missing aspiration shows up in Azure's phoneme scores or NBest; whether Azure's reference assumes weak forms of function words; whether vowel-length ratios from Duration are usable. Results go into the relevant ticket and, if they change a decision, into this spec.
- **Whisper (checked 2026-12-22, Workers AI pricing page)**: 10,000 neurons a day free; `whisper-large-v3-turbo` takes about 47 per audio minute, so a diagnosis (under a minute of Fresh Passage) uses about 0.5% of a day. The Fresh Passage is recorded in chunks, so each chunk is one `/whisper` request and the WER is taken over all of them.
- **Baseline noise**: per item, the larger of the difference between the two Baseline diagnoses, one standard error of such a difference, and one error. The Word List words are left out of the comparison, because the first diagnosis says all of them and later ones only the Targets' words.
- **Calibration**: the 80 threshold and the error cut-off of 60 are starting values; they are reviewed after 2–3 weeks of data and at each diagnosis.
- **Optional human rating** after 6 months (e.g. italki), blind, on the two kept Fresh Passage recordings.
- **Repo visibility**: the code repo is public; it must never hold personal data or secrets.
- If the Effectiveness Criterion is not met: check the data, then change the programme, then (after 6 months with flat independent measures) consider another engine or lessons with a human.
