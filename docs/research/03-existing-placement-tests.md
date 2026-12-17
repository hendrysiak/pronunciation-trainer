# Research 03: Existing tests and scales as a basis for the placement test and audit

Ticket: [Which existing tests and scales should the placement test and audit build on?](https://github.com/hendrysiak/pronunciation-trainer/issues/4)
Date: 2026-12-16. Sources checked directly (WebFetch) unless stated otherwise.

## TL;DR

- **Recognised ready-made tests cannot legally be "embedded".** EF SET, British Council EnglishScore and Cambridge materials are free for the test taker, but I found no licence, API or permission to use their items in someone else's tool. At most we can link to them as an external calibration test.
- **What is recognised is scales and descriptors**, not item banks: CEFR (including the new *Phonological control* scale), IELTS and Cambridge criteria, GSE. We base scoring on them and generate items ourselves.
- **Pronunciation** in recognised systems is assessed for **intelligibility**, not native accent. That fits the project's goal.
- **Legally usable as-is:** NGSL (CC BY-SA 4.0), Nation's Vocabulary Size Test, speechocean762 (data for calibrating pronunciation scoring) and Azure Pronunciation Assessment (paid API).

## 1. Source overview: what it is and what is allowed

| Source | What it offers | Speaking/pronunciation? | What is legally allowed |
|---|---|---|---|
| **CEFR Companion Volume (2020)**, Council of Europe | A1–C2 descriptors for all skills; the *Phonological control* scale on p. 133 (ch. 5.1) | Yes: 3 subscales | Footer: "All rights reserved…", translation or reproduction requires written permission from the Directorate of Communication ([PDF](https://rm.coe.int/16809ea0d4)). **Conclusion:** in the tool we paraphrase descriptors and cite the source. We do not copy whole scales. For wider distribution it is worth asking for permission. |
| **EF SET** | A 0–100 test mapped to A1–C2. 2-skill version (R+L, 50 min), 4-skill (R+L+S+W, 90 min, speaking and writing scored by AI), 15-min trial ([FAQ](https://www.efset.org/faq/)) | Yes (4-skill) | Free for the test taker. The FAQ mentions no API or embedding; there is a paid offer for companies and schools ([FAQ](https://www.efset.org/faq/), [EF corporate](https://www.ef.com/wwes/corporate/language-testing/)). **Conclusion:** only as an external link ("take EF SET, enter your score"). No reuse terms found, so I assume items may not be copied. |
| **British Council EnglishScore** | Free app: grammar, vocabulary, reading, listening; result A2–C1; paid certificate ([BC](https://www.britishcouncil.org/english/learn-online/englishscore)) | No | No API or embedding. External test only. |
| **Cambridge English (B2 First, C1 Advanced)** | Public handbooks, sample papers, speaking assessment scales ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF), [C1 speaking scales](https://www.cambridgeenglish.org/images/167865-cambridge-english-advanced-cae-speaking-assessment-scales.pdf)) | Yes | No licence note found in the fetched text. Materials are © Cambridge, and test collections are paid books ([sample frontmatter](https://assets.cambridge.org/97813165/03577/frontmatter/9781316503577_frontmatter.pdf), not analysed). **Conclusion:** criteria may be paraphrased and used as a rubric. We do not copy items. |
| **IELTS Speaking band descriptors** | Public version of the 0–9 descriptors ([PDF](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf), [key criteria](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-key-assessment-criteria.pdf)) | Yes | The document is public but has no explicit licence that I found. We use it as a rubric model, paraphrased and referenced. |
| **English Vocabulary / Grammar Profile** (Cambridge and partners) | Words and grammar structures assigned to A1–C2 | No | EGP: free for non-commercial use. EVP: access after registration, "for a limited time for free" ([Wikipedia](https://en.wikipedia.org/wiki/English_Profile), secondary source, to verify on englishprofile.org). Good for calibrating item level. We do not copy it wholesale. |
| **Pearson GSE Learning Objectives** | Free PDFs with objectives (R/W/L/S) for adults, including Professional English; GSE↔CEFR mapping ([Pearson](https://www.pearson.com/english/about/gse/learning-objectives.html)) | Yes (speaking objectives) | Free to download, but the page footer says "all rights reserved", with an explicit reservation on text/data mining and AI training. For reading and inspiration. We do not feed prompts with them wholesale. |
| **DIALANG** (Lancaster) | Formerly a free diagnostic test of R/W/L/grammar/vocabulary with CEFR self-assessment ([Wikipedia](https://en.wikipedia.org/wiki/DIALANG)) | No | **Shut down in 2024** due to technical incompatibility and lack of funding ([Lancaster](https://wp.lancs.ac.uk/ltrg/projects/dialang-2-0/)). Not usable. |
| **NGSL 1.2** | 2,809 core words and related lists: TSL (TOEIC), BSL (Business), NAWL (Academic) ([NGSL](https://www.newgeneralservicelist.com/new-general-service-list)) | No | **CC BY-SA 4.0**: may be used and modified with attribution, changes under the same licence. |
| **Vocabulary Size Test** (Nation & Beglar) | 14k version (140 items) or 2×20k (100 items each), multiple choice, score × 100/200 = number of word families ([specification](https://www.wgtn.ac.nz/lals/resources/paul-nations-resources/vocabulary-tests/the-vocabulary-size-test/Vocabulary-Size-Test-information-and-specifications.pdf)) | No | No permission needed for research, citation is enough. Use in an app is not explicitly covered, so for wider distribution it is worth asking the authors. |
| **speechocean762** | 5,000 sentences read by non-native speakers (L1: Mandarin), ratings by 5 experts at sentence, word and phoneme level ([OpenSLR](https://openslr.org/101/), [HF README](https://huggingface.co/datasets/mispeech/speechocean762/blob/main/README.md)) | Pronunciation | OpenSLR states **CC BY 4.0**, the HF README **Apache-2.0**. Both allow commercial use with attribution. |
| **Azure AI Speech – Pronunciation Assessment** | Accuracy (phoneme, syllable, word), Fluency, Completeness, Prosody (en-US only), PronScore; scripted and unscripted modes; phonemes in IPA or SAPI ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)) | Pronunciation | Paid API, under the service licence. The "content assessment" module (vocabulary, grammar, topic) was retired from SDK 1.46; Microsoft recommends an LLM for that ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)). |

## 2. How recognised systems assess speaking and pronunciation

### CEFR: *Phonological control* (Companion Volume 2020)
The scale has three subscales: **Overall phonological control**, **Sound articulation** and **Prosodic features** ([CoE](https://coe.int/web/common-european-framework-reference-languages/phonological-competence)). The core principle is **intelligibility, not nativeness**. The scale's author writes that scales of the type "no accent → accented and hard to understand" make little sense. The scale was validated qualitatively on 250 people and quantitatively on 272 ([Piccardo, CoE](https://rm.coe.int/the-new-scale-for-phonological-control-piccardo-/1680788b29)).

Paraphrase of the target levels (source as above):
- **B2.** Overall: intonation and stress usually correct, sounds clear, foreign accent has little or no effect on intelligibility. Articulation: most sounds clear, a few systematic errors do not harm intelligibility. Prosody: stress, intonation and rhythm support the message, L1 influence visible.
- **C1.** Overall: full range of phonological features, intelligible throughout, a noticeable accent does not get in the way. Articulation: almost all sounds controlled, usually self-corrects clear errors. Prosody: fluent speech, rare slips in stress, rhythm or intonation that do not affect intelligibility.

This is a ready skeleton for a B2 and C1 pronunciation rubric. The full text is on p. 133 of the [Companion Volume](https://rm.coe.int/16809ea0d4).

### IELTS Speaking (0–9 scale)
Four equally weighted criteria: Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, **Pronunciation**. For pronunciation, band 6 means variable control, weaker rhythm in fast speech and generally easy to understand. Band 8 means a wide range of features, flexible intonation and sentence stress, and minimal effect of a foreign accent on intelligibility. Band 7 has no description of its own: it is all features of 6 and some of 8 ([IELTS PDF](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf)).

### Cambridge C1 Advanced (0–5 scale)
Analytic criteria: Grammatical Resource, Lexical Resource, Discourse Management, **Pronunciation**, Interactive Communication. Plus a global mark (Global Achievement). Pronunciation at 3: intelligible, appropriate intonation, word and sentence stress, clear sounds. At 5: in addition, effective use of stress and intonation to convey and reinforce meaning ([Cambridge scales](https://www.cambridgeenglish.org/images/167865-cambridge-english-advanced-cae-speaking-assessment-scales.pdf)). The B2 First speaking test lasts 14 minutes and is taken in pairs or threes ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF)). Interactive Communication fits the IT-meeting context well.

### Automatic (machine) scoring
- **Azure Pronunciation Assessment** returns phoneme- and word-level scores, the error type (e.g. mispronunciation, omission) and prosody for en-US, matching the chosen General American model ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)). Scores are Microsoft's internal 0–100 scale, not a CEFR level. The mapping to B2/C1 must be calibrated ourselves.
- **speechocean762** shows a typical human-rating scheme: sentence (accuracy, fluency, prosodic 0–10, completeness), word (accuracy, stress), phoneme (0–2) ([HF](https://huggingface.co/datasets/mispeech/speechocean762/blob/main/README.md)). It can serve as a data format and test set for our own scoring, with one caveat: the speakers' L1 is Mandarin, not Polish.

## 3. Options per skill

| Skill | Option A: external recognised test (link) | Option B: own items based on recognised scales | Notes |
|---|---|---|---|
| Reading | EF SET (2-skill), EnglishScore | IT texts generated by an LLM, level checked against CEFR (Reading) descriptors and EVP | Calibration: compare with EF SET results on a few learners |
| Listening | EF SET, EnglishScore | TTS recordings and meeting excerpts, LLM questions | Same notes as reading |
| Grammar | EnglishScore | Item pool built from EGP (B2/C1 structures); EGP non-commercial only | Adaptive: quickly rule out A2/B1 |
| Vocabulary | — | **Nation's VST** (ready, free for research) and items on **NGSL/BSL/NAWL (CC BY-SA)** and IT vocabulary from GLOSSARY.md | The strongest "ready" option in the whole set |
| Writing | EF SET 4-skill (AI) | An email or meeting summary task, LLM-scored against the CEFR rubric (Written production) and Cambridge writing criteria (Content, Communicative Achievement, Organisation, Language, 0–5) ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF)) | |
| Speaking | EF SET 4-skill (AI) | A stand-up or incident-description task. Transcript plus LLM scoring against a rubric combining IELTS (4 criteria) and Cambridge (Discourse Mgmt, Interactive Comm.) | Report as an approximate CEFR level |
| Pronunciation | — (no free public test gives a separate pronunciation score) | Reading aloud (scripted) and free speech (unscripted) in Azure PA. Score mapped to the 3 CEFR *Phonological control* subscales. Plus a list of typical Polish errors (e.g. /θ/, /ð/, /w/–/v/, vowel reduction) | Calibrate thresholds on a few human-rated samples |

## 4. Risks and gaps

- **Licences:** no EF SET reuse terms found. The EVP licence is described only by a secondary source. The © note in the Cambridge and IELTS PDFs did not come through in the fetched text. While the tool is private and non-commercial the risk is low, provided we paraphrase and do not copy items. Publishing for many learners requires verification.
- **Validity:** our own descriptor-based test is an **estimate** of level, not a certificate. This must be communicated to learners.
- **Pronunciation scoring:** Azure scores conformity to an en-US reference, not intelligibility. CEFR puts intelligibility first. Errors that harm intelligibility (priority) must be clearly separated from accent features that do not.
- **DIALANG** is out, unavailable since 2024.

## 5. Recommendation

1. **Assessment framework = CEFR Companion Volume.** Every audit result is reported as a CEFR level. Rubrics are built from paraphrased descriptors, and for pronunciation from the 3 *Phonological control* subscales (principle: intelligibility over nativeness).
2. **Speaking rubric = an IELTS and Cambridge hybrid**: Fluency/Discourse, Lexis, Grammar, Pronunciation, Interactive Communication. The LLM scores from the transcript, Azure PA scores pronunciation.
3. **Placement test = our own short adaptive items** (reading, listening, grammar, vocabulary, writing, speaking, pronunciation). Vocabulary is based on **VST + NGSL/BSL/NAWL**, the only fully open "ready" materials.
4. **External calibration = EF SET** (free, CEFR, 4 skills) as an optional link. The learner enters their score and we compare it with our estimate. We do not embed or copy EF, Cambridge or British Council items.
5. **Pronunciation = Azure Pronunciation Assessment (en-US)** with a mapping to CEFR, calibrated on a dozen or so human-rated samples. speechocean762 (CC BY 4.0 / Apache-2.0) serves as a data-format model and test set.
6. Before sharing the tool more widely, get the Council of Europe's permission to quote descriptors and check the EVP, EGP and VST terms.
