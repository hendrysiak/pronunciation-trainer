# Grammar Catalogue content

Ticket: [Grammar Catalogue v1: research and content](https://github.com/hendrysiak/pronunciation-trainer/issues/39) · As of 2026-12-18 · Content: [`content/grammar-catalogue.v1.json`](../../content/grammar-catalogue.v1.json) · Companion note on pronunciation: [11-error-catalogue-and-word-list](11-error-catalogue-and-word-list.md)

**Source marking.** (S) = secondary source (a teacher's description or a summary of others' work). Where a primary text could not be read, this is stated explicitly. Numbers in brackets point to the source list at the end and to `references` in the content file.

## TL;DR

- **Top of the queue (high: clarity and frequency both high):** present perfect vs past simple (GR1) and the present perfect for a period up to now, where Polish uses the present (GR2: *I work here for five years*). Both change the time the listener understands, and Polish has no grammatical perfect [7][11].
- **Medium–high:** *-ed/-ing* adjectives (GR3: *I'm boring*), question word order and auxiliaries (GR4), articles, split into *a/an* omission (GR5) and *the* vs no article (GR6), prepositions (GR7), *since/for/ago* (GR8).
- **Medium:** missing subjects and dummy *it/there* (GR9), present simple vs continuous for habit vs now (GR10), verb patterns (GR11).
- **Low–medium and low:** indirect questions (GR12), countable vs uncountable nouns (GR13), *will/would* in *if-* and time clauses (GR14), stative verbs in the continuous (GR15), double negatives (GR16), *he/she* for things (GR17).
- **Evidence is thin on frequency.** The studies found are descriptive or small (articles: 25 and 60 learners, written cloze tests [2][3]; prepositions: three learners [12]). No error-tagged count of Polish learners' grammar errors at B2/C1 was found. The frequency rating is therefore a judgment from how many independent sources name the error and whether it persists at an advanced level. The Learner's **Grammar Profile** replaces it with their own frequency, as the Error Profile does for pronunciation.

## 1. Basis for prioritisation

**Priority = impact on clarity × frequency among Polish speakers at B2/C1** (spec, Grammar Catalogue v1). Each factor is rated high, medium or low and scored 3, 2 or 1. The product sets the priority: 9 high, 6 medium–high, 4 medium, 3 low–medium, 2 or 1 low. The core checks that every item's priority follows from its two ratings (`grammarPriority`) and that the items are in priority order.

**Impact on clarity.** Burt and Kiparsky's distinction, as used by Hendrickson: a *global* error stops a listener from understanding the message or makes it misleading; a *local* error makes a sentence sound wrong while the meaning still gets through [13]. Hendrickson found vocabulary, prepositions and pronouns most often behind global errors, and classed word order and past-tense forms as local in his data [13]. I rate clarity **high** when the wrong form says something else (a different time frame in GR1 and GR2, the opposite feeling in GR3), **medium** when context usually rescues the meaning but the form can mislead (articles, prepositions, questions, missing subjects, double negatives), and **low** when the meaning is always clear (indirect questions, uncountables, *will* after *if*, stative continuous).

**Frequency.** Rated **high** when several independent sources describe the error as typical of Polish speakers and a transfer mechanism explains it (no perfect, no articles, no auxiliary in questions, *od* for both *since* and *for*), or a study shows it persists at an advanced level; **medium** when one or two sources name it and it is less prominent at B2/C1; **low** when it is mostly a lower-level error.

**What the core uses.** The ratings are data: the Grammar Profile multiplies the priority weight by the Learner's own frequency (errors per opportunity from free speech and written answers), so a wrong rating here only changes where an item starts.

## 2. Sources and what they support

- **Articles.** Ekiert (25 participants, fill-in test): zero article where one is needed was the most common error at every level; overuse of *the* peaked at the intermediate level; generic and idiomatic uses had the lowest accuracy and did not improve past the low level [2]. Świątek (60 learners, 87 article gaps): idiomatic uses hardest at every level (68% correct in the advanced group) [3]. Derkach and Alexopoulou (EFCAMDAT, not Polish): learners with article-less L1s are less accurate; *a* is harder than *the*; omission is the main error and is still present at B2 [4].
- **Tense and aspect.** Chłopek: Polish has no grammatical perfect, so learners default to the past simple for present-perfect meanings; Polish present does not mark the progressive, so *What do you do?* is used for an ongoing activity [7]. Krzeszowski: perfect phrases have no counterpart in Polish; learners omit auxiliaries and the personal pronoun [11]. Rosario: perception of the universal perfect is weaker at lower proficiency [9]. Skałba: Polish–English bilinguals at very high proficiency still process the present perfect differently from native speakers [10]. Chłopek on stative verbs: one Polish imperfective present covers progressive and stative meanings [8].
- **General profiles.** British Council / EAL Nexus profile of Polish: past for present perfect, *have seen it last month*, *I'm interesting in music*, *do* in questions, articles dropped or overused, verb patterns, prepositions, countables, *he/she* for things [1]. Świątek and Pluszczyk (PELCRA excerpts): articles (*the Gdańsk*), auxiliaries in short answers, *I haven't seen her yesterday*, prepositions (*go to home*), *-ed/-ing* adjectives [5]. Jaskulska and Łockiewicz (school learners): no question inversion, inversion kept in embedded questions, *her advices*, past simple vs present perfect [6].
- **Prepositions.** Wargoś: direct interference 30%, calques 25%, wrong collocations 25%, omissions and extra prepositions 20% of preposition errors (three learners) [12].
- **Teacher descriptions (S).** *If I will see him*, *I live here two years*, plural *advice* [15]; *I am working here since May*, *Is raining*, *You can swim?*, *three advices*, *I didn't see nobody* [16].
- **Not read.** The chapter on Polish speakers in *Learner English* (Śpiewak and Gołębiowska) is the standard teacher reference; only its abstract, which covers pronunciation, was available [14].

## 3. The items

Each item in the content has an English description of the error, a **Polish explanation** shown when a Grammar Target starts, a description of its **opportunities** (where the item applies, for the model that analyses transcripts), contrasting **examples** (wrong and right) and **item patterns** for the four rungs of the Grammar Ladder. Examples and patterns use IT and everyday sentences.

| Code | Item | Clarity | Frequency | Priority | Sources |
|---|---|---|---|---|---|
| GR1 | Present perfect vs past simple | high | high | high | [1][5][6][7][10][11][13][15] |
| GR2 | Present perfect for a period up to now | high | high | high | [7][9][11][15][16] |
| GR3 | *-ed* vs *-ing* adjectives | high | medium | medium–high | [1][5] |
| GR4 | Question word order and auxiliaries | medium | high | medium–high | [1][6][15][16] |
| GR5 | Missing *a/an* | medium | high | medium–high | [1][2][3][4][5][13][16] |
| GR6 | *The* vs no article | medium | high | medium–high | [1][2][3][5] |
| GR7 | Prepositions | medium | high | medium–high | [1][5][12][13][16] |
| GR8 | *Since*, *for* and *ago* | medium | high | medium–high | [15][16] |
| GR9 | Missing subject, dummy *it/there* | medium | medium | medium | [11][16] |
| GR10 | Present simple vs continuous | medium | medium | medium | [7][8] |
| GR11 | Verb patterns | medium | medium | medium | [1][6] |
| GR12 | Indirect questions | low | high | low–medium | [6] |
| GR13 | Countable vs uncountable | low | high | low–medium | [1][6][15][16] |
| GR14 | *Will/would* in *if-* and time clauses | low | high | low–medium | [15] |
| GR15 | Stative verbs in the continuous | low | medium | low | [8] |
| GR16 | Double negatives | medium | low | low | [16] |
| GR17 | *He/she* for things | medium | low | low | [1] |

Notes on the less obvious ratings:

- **GR2 is separate from GR1.** *I work here for five years* is a different mistake from *I have seen it last week*: Polish uses the present tense for a period up to now, and in English the present simple with *for* reads as a plan (*I'm here for two weeks* = my stay lasts two weeks). That makes it a clarity problem, not just a form problem.
- **GR3 rates clarity high** because *I'm boring* says the opposite of *I'm bored*. Its frequency is medium: two sources name it [1][5], with no count.
- **Articles are medium clarity, not low.** Most article errors are local [13], but *a* and *the* carry new vs known information and *I like music* vs *I like the music* differ in meaning. Article errors are also the most persistent and most noticed sign of a Polish speaker [2][3][4], so they sit just below the tense items.
- **GR8, GR12 and GR14 have high frequency on weak evidence** (one school-level study for GR12, teacher descriptions and the Polish mapping for GR8 and GR14); each has an open question in the content.
- **GR1 and American English.** With *yet*, *already* and *ever*, American English also accepts the past simple (*Did you eat yet?*), so GR1's examples and exercises use only cases wrong in both varieties: a perfect with a finished time or in a *When* question. The Polish explanation says so.
- **GR9** is rated medium frequency: Polish is a null-subject language, but at B2/C1 the omission shows mostly with dummy *it/there* (*Is important to…*, *Is a problem with…*), which is my judgment, not a count.
- **Left out:** subject–verb agreement (*he don't*), because Polish has rich agreement and the transfer story does not predict it; word order beyond questions (named in [6][16], but mostly at school level); lexical pairs such as *lend/borrow* and *make/do*, which belong to vocabulary.

## 4. Item patterns

A pattern describes how exercise items for one rung are made. Haiku generates items from a pattern (`POST /grammar/items`), and the core checks each generated item against it with `exerciseItemProblems` before it is shown; the same check runs on each pattern's sample when the catalogue loads.

| Kind | Rungs | Item | Checked by the core |
|---|---|---|---|
| `choice` | recognise | a sentence with one gap `___` and a closed set of `options` | one gap; the answer (and every accepted answer) is an option |
| `gap` | recognise, correct | a sentence with one gap, often with the verb in brackets | one gap; an answer; if options are given, the answer is one |
| `correct` | correct, say | a wrong sentence to rewrite | an answer that differs from the prompt; no gap |
| `transform` | correct, say | a sentence to rewrite using a `cue` | a cue and an answer; no gap |
| `prompt` | use | a free-response question that needs the structure | no answer, no gap |

On the *say* rung the Learner reads the answer of a `correct` or `transform` item aloud, checked from the transcript. Every item has a pattern for each rung; the core refuses an item that leaves a rung uncovered or a pattern on a rung its kind cannot serve. `guidance` tells the generating model what to vary.

## Open questions

1. **Frequency at B2/C1.** No error-tagged count of Polish learners' grammar errors at B2/C1 was found. The PELCRA and PICLE corpora could give one; the Grammar Profile will give the Learner's own.
2. **Since/for/ago (GR8), indirect questions (GR12) and will after if (GR14).** Named only by teacher descriptions or one school-level study; to confirm from the Learner's free speech.
3. **Learner English.** The Polish chapter [14] was not available; worth reading if a copy turns up, to check the list and the examples.
4. **Opportunities from Haiku.** Each item's `opportunity` text is written for the model that marks where the item applies; how well it does this is to check on real transcripts when `POST /grammar/analyse` is built.

## Sources

1. https://www.bell-foundation.org.uk/app/uploads/2020/09/LI-Polish.pdf (Matzak, adapted by EAL Nexus, *Polish: language information*, British Council 2014)
2. https://core.ac.uk/download/161452112.pdf (Ekiert 2004, *Acquisition of the English article system by speakers of Polish in ESL and EFL settings*, TC Working Papers in TESOL & Applied Linguistics 4(1))
3. https://czasopisma.pan.pl/Content/89082 (Świątek 2011, *Acquisition of English article system by Polish learners in different proficiency groups*, Linguistica Silesiana 32)
4. https://cambridge.org/core/services/aop-cambridge-core/content/view/FF80FBB18B93015F568E374921498E9E/S0272263123000463a.pdf/definite-and-indefinite-article-accuracy-in-learner-english-a-multifactorial-analysis.pdf (Derkach and Alexopoulou 2024, *Studies in Second Language Acquisition* 46; German, Portuguese, Chinese and Russian learners, not Polish)
5. https://ojs.academicon.pl/jezykoznawstwo/article/download/6864/8102/22493 (Świątek and Pluszczyk 2023, *The analysis of second language learners' difficulties: the case of Polish learners of English*, Językoznawstwo 2(19))
6. https://czasopisma.bg.ug.edu.pl/index.php/pwe/article/download/643/443 (Jaskulska and Łockiewicz 2017, *Polish as L1, English as L2*, Problemy Wczesnej Edukacji 2(37); school learners, no counts)
7. https://czasopisma.kul.pl/index.php/LingBaW/article/download/5648/5380/17641 (Chłopek 2017, *'TAM' in English constructions vs. Polish renditions*, Linguistics Beyond and Within 3; descriptive)
8. https://open.icm.edu.pl/items/d3b655e7-8744-4940-a8da-627d535b8dda (Chłopek 2018, chapter on English stative verbs in the present vs Polish versions; abstract)
9. https://doaj.org/article/e2865ba141254e019b8a32c22bbc294b (Rosario 2022, *Perception of the English universal present perfect in Polish learners of English and British native speakers*, Tertium 7(1); abstract)
10. https://bip.amu.edu.pl/__data/assets/pdf_file/0026/582443/Skalba-Anna_streszczenie-rozprawy-doktorskiej_EN.pdf (Skałba, PhD dissertation summary, AMU; processing of the present perfect)
11. https://pressto.amu.edu.pl/index.php/gl/article/viewFile/18257/18795 (Krzeszowski, *English tense expressing verb phrases in the process of teaching Polish students*, Glottodidactica; year not shown in the PDF)
12. https://pressto.amu.edu.pl/index.php/n/article/download/49142/43217/133315 (Wargoś 2026, *Contrastive teaching of prepositions in English and Polish*, Neofilolog 66/1; three learners)
13. https://files.eric.ed.gov/fulltext/ED135260.pdf (Hendrickson 1976, *Error analysis and selective correction in the adult ESL classroom*, ERIC ED135260; global and local errors after Burt and Kiparsky 1972)
14. https://www.cambridge.org/core/books/learner-english/polish-speakers/BC3018A79FB351362F570FE55A0CA555 (Śpiewak and Gołębiowska 2001, *Polish speakers*, in Swan and Smith (eds), *Learner English*, 2nd ed.; only the abstract read)
15. https://www.theteflacademy.com/blog/common-problems-for-polish-learners-of-english/ (S; The TEFL Academy, teacher blog)
16. https://www.learnenglishfeelgood.com/english-for-polish-speakers.html (S; Learn English Feel Good, teacher site)
