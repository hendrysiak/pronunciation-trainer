# Error Catalogue content and starter Word List

Ticket: [What exactly is in the starter catalogue and the word list?](https://github.com/hendrysiak/pronunciation-trainer/issues/12) · As of 2026-12-17 · Reference accent: General American (GA) · Catalogue shape: [Which pronunciation errors do we train, and in what order?](https://github.com/hendrysiak/pronunciation-trainer/issues/7) · Engine facts: [01-pronunciation-scoring-tools](01-pronunciation-scoring-tools.md)

**Notation.** Transcriptions use the IPA symbols Azure uses for en-US (e.g. /i/ instead of /iː/, /u/, /ɑ/, /ɔ/, /ɝ/, /ɚ/; no length mark and no flap /ɾ/, which is not in the en-US set) [3]. This way the catalogue can be compared directly with the `Phoneme` field in Azure's result. GA pronunciation with a flap (e.g. *data* [ˈdeɪɾə]) is noted in remarks.

**Source marking.** (S) = secondary source (a description of others' research). Where the primary text could not be read (Brown 1988/1991, Catford 1987, Munro and Derwing 2006, the books by Sobkowiak and Szpyra-Kozłowska 2015), this is stated explicitly.

## TL;DR

- **Top of the queue (large impact on intelligibility and common among Poles):** aspiration of /p t k/, final devoicing together with vowel length before a voiced consonant, /ɪ/–/i/, /æ/–/ɛ/, the vowel /ɝ/ (NURSE: *work*, *nurse*), sentence stress (nuclear stress), and **words pronounced "from spelling"** (*said*, *foreign*, *height*). These items are in the Lingua Franca Core (LFC) or have high functional load, and the Polish literature describes them as typical [5][6][7][8][13][14][23][24].
- **Middle:** word stress (especially shifting left in words like *develop*, *computer*), /oʊ/–/ɔ/–/ɑ/, /ʌ/ (including spelling errors: *country*), schwa in unstressed syllables, /ŋ/ (+[k/g]), /w/–/v/, linking instead of a glottal stop.
- **Low (practise, but not at the start):** /θ ð/, /ʊ/–/u/, dark /l/, /r/ quality, Polish "hard" /ʃ tʃ/, stress-timed rhythm and weak forms, tone movement. LFC considers them unnecessary for intelligibility, and /θ/–/f/ and /ʊ/–/u/ have low functional load [6][7][9][10].
- **Azure measures phonemes hard** (phoneme score + NBest: what was said instead of the reference) and words [1]. **Indicative Measure**: word stress (no stress field in the syllable result), intonation (only the `Monotone` flag), rhythm, weak forms, linking (indirectly via `UnexpectedBreak`/Fluency/ProsodyScore), and aspiration and dark /l/ (no separate symbols in the en-US set) [1][3].
- **Word List:** 52 words (24 IT, 28 everyday). Some everyday ones come from Szpyra-Kozłowska's research, which treats frequently mispronounced words, not single sounds, as the priority [23][24][25]. The IT words are my own selection (no primary research), using the same error mechanisms.

## 1. Basis for prioritisation

**Priority = impact on intelligibility × typical frequency among Poles** (decision from the error-catalogue ticket). In the learner's profile, frequency is replaced by their own frequency from the diagnosis.

**Lingua Franca Core (Jenkins 2000, 2002).** LFC is the set of features without which misunderstandings occurred in conversations between non-native English users [5].
- *Core (important):* all consonants except /θ ð/; aspiration of initial /p t k/; word-initial consonant clusters (omission in middle and final positions is acceptable); vowel length, including shortening before a voiceless consonant (*kit* shorter than *kid*); the quality of the NURSE vowel /ɝ/; sentence stress, including contrastive stress [6][7].
- *Outside the core:* /θ ð/, dark /l/, vowel quality (except NURSE, as long as consistent), weak forms, some connected-speech phenomena (e.g. assimilation), word stress, stress-timed rhythm, tone movement [6][7].
- *Notes:* LFC also requires rhotic /r/ and not flapping /t/ [7] (S). In GA the flap is the norm, so we accept the flap as correct, but [t] is not an error either. LFC describes communication between non-native speakers; Szpyra-Kozłowska considers it preliminary and in need of further research [25] (S). Some LFC items have been disputed (e.g. /θ ð/, word stress) [7] (S). So I treat LFC as one of two pillars, not the only criterion.

**Functional load (FL).** FL measures how many word pairs a contrast distinguishes. Catford (1987) counted minimal pairs; Brown (1988/1991) added weighting by word frequency and part of speech. The two lists largely agree [8] (S).
- *High FL* (per secondary sources): /p/–/b/ (highest in Brown), /l/–/r/, /i/–/ɪ/, /æ/–/ɛ/, /ɔ/–/oʊ/ [8][9][10] (S); in Gilner and Morales' ranking for the 10,000 most frequent words also /t/–/d/, /k/–/g/, /s/–/z/, /ɪ/–/ɛ/, /ɛ/–/ʌ/ [12].
- *Low FL:* /f/–/θ/ (lowest in Brown), /θ/–/t/, /ʊ/–/u/, /tʃ/–/dʒ/ [9][10] (S); in Suzukida and Saito's study also /ð/–/z/, /θ/–/s/ [11].
- *Evidence of impact:* Munro and Derwing (2006) showed that errors in high-FL contrasts reduce intelligibility more than low-FL errors [8] (S; original not read). Suzukida and Saito: only errors in high-FL consonants consistently lowered native listeners' intelligibility ratings [11].
- *Not verified:* Brown's exact rank numbers for pairs outside the list above (e.g. /w/–/v/, /n/–/ŋ/, /ʌ/–/ɑ/). Brown's original and the table in Gilner's paper were unavailable.

**Lexical errors.** Szpyra-Kozłowska and Stasiak argue that words memorised in a wrong, "spelling" form (*foreign* as [foˈrejn]) hinder communication more than general phonemic and prosodic errors [24]. This claim rests on their earlier research, not on data in that article [24]. In a study of advanced students only 41% of 1600 test-word pronunciations were correct [23]. Hence a separate Word List (section 9).

## 2. What Azure measures hard and what indicatively

| Area | What Azure gives | Rating |
|---|---|---|
| Phonemes | `AccuracyScore` per phoneme (en-US, IPA) and `NBestPhonemes`, i.e. candidate phonemes with scores (e.g. reference /ɛ/, heard /ə/) [1] | **hard** for contrasts the en-US set writes with different symbols: /ɪ/ vs /i/, /æ/ vs /ɛ/, /ʌ/ vs /ɑ/, /ɝ/, /θ/ vs /f/ /t/ /s/, /ŋ/, /w/ vs /v/, /d/ vs /t/ [3] |
| Features without a symbol | The en-US set has no aspiration (ʰ), dark /l/ or flap [3] | **indicative** (at most indirectly via the phoneme score) |
| Length | `Duration` of each phoneme (100 ns units) [1] | **indicative** (vowel-length ratios must be computed ourselves; no norm from Microsoft) |
| Words | Word `AccuracyScore`; `Mispronunciation` at a score < 60; `Omission`/`Insertion` only with a reference text [1] | **hard**, with a caveat: a similar-sounding different word (*they* instead of *there*) can get a high score; Microsoft recommends comparing the recognised text with the reference and treating phoneme scores as a heuristic [4] |
| Syllables | Syllable `AccuracyScore` (en-US only) [1] | no stress marker in the result [1], so word stress: **indicative** |
| Prosody | `ProsodyScore` (stress, intonation, pace, rhythm; whole utterance, en-US only) [1][2] | **indicative** |
| Pauses | `UnexpectedBreak` / `MissingBreak` with a confidence level (recommended threshold 0.75) [1] | **indicative** |
| Intonation | only `Monotone`, detected for the whole utterance and attached to every word; no per-word tone [1] | **indicative** |

General caveat: the score is a "distance" from native speakers in the training data (over 100,000 h), not a measure of intelligibility [2]. Voice quality and noise affect the score [2].

## 3. Sounds

Ordered by priority. Minimal pairs in Azure-compatible IPA.

### G1. Missing aspiration of /p t k/ — **priority: high**
- **Error:** Polish /p t k/ are unaspirated; a native listener may hear /b d g/ (*town* as *down*); aspiration is hard to carry into free speech [13].
- **Rationale:** LFC core [6][7]; /p/–/b/, /t/–/d/, /k/–/g/ are high-FL contrasts [9][10][12].
- **Examples:** pin /pɪn/ – bin /bɪn/; town /taʊn/ – down /daʊn/; coat /koʊt/ – goat /goʊt/; pair /pɛr/ – bear /bɛr/; *but no aspiration after /s/:* spin, stack, skill.
- **Azure:** **Indicative Measure**. Aspiration has no separate symbol [3]; missing aspiration may lower the /p t k/ score or give /b d g/ in NBest, but this is uncertain. To check on test recordings.

### G2. Final devoicing + vowel length — **priority: high**
- **Error:** Polish final devoicing (*bad* as *bat*), often with a shorter vowel; pairs like *pat/pad* merge [14] (S). In English the main cue to final voicing is the longer vowel; in Polish this difference is minimal [16]. Schwartz links devoicing in Poles with a glottal stop before a following vowel-initial word [15].
- **Rationale:** LFC core (consonants and shortening before voiceless) [6][7]; /t/–/d/, /s/–/z/ high FL [10][12].
- **Examples:** bad /bæd/ – bat /bæt/; leave /liv/ – leaf /lif/; eyes /aɪz/ – ice /aɪs/; dog /dɔg/ – dock /dɑk/; *IT:* code /koʊd/ – coat /koʊt/.
- **Azure:** final consonant **hard** (/d/ vs /t/ in NBest); vowel length **indicative** (from the `Duration` field) [1].

### G3. /ɪ/–/i/ — **priority: high**
- **Error:** one Polish [i] for both (*ship/sheep*), no length contrast [14] (S); for advanced learners words with a sequence of high front vowels are very hard (*cheating*, *receiving*: 7.5% correct) [23].
- **Rationale:** LFC core (length) [6][7]; high FL in Catford and Brown [8] (S).
- **Examples:** ship /ʃɪp/ – sheep /ʃip/; live /lɪv/ – leave /liv/; fill /fɪl/ – feel /fil/; bit /bɪt/ – beat /bit/; *IT:* fit /fɪt/ – feat /fit/.
- **Azure:** **hard** (separate symbols /ɪ/ and /i/) [3].

### G4. /æ/–/ɛ/ (and /æ/→[a]) — **priority: high**
- **Error:** /æ/ replaced by Polish [ɛ] or [a], more often [a] [13]; *man/men* [14] (S).
- **Rationale:** /æ/–/ɛ/ is a high-FL contrast [9][12] (S). LFC does not require vowel quality, but here the contrast rests mainly on quality, so FL prevails.
- **Examples:** bad /bæd/ – bed /bɛd/; man /mæn/ – men /mɛn/; sad /sæd/ – said /sɛd/; pan /pæn/ – pen /pɛn/; *IT:* cache /kæʃ/, stack /stæk/, back-end /ˈbækˌɛnd/.
- **Azure:** **hard** (/æ/, /ɛ/ separate; [a] shows up as /ɑ/ or /ʌ/ in NBest) [1][3].

### G5. NURSE /ɝ/ and /ɚ/ — **priority: high**
- **Error:** /ɝ/ as Polish [o] or [ɛ] [14] (S), often with spelling pronunciation: *work* as [work], *nurse* as [nars], *Turner* [ˈtarner] [24].
- **Rationale:** the only vowel whose quality LFC considers necessary [7] (S). Confusing *work*/*walk* directly risks misunderstanding.
- **Examples:** work /wɝk/ – walk /wɔk/; word /wɝd/ – ward /wɔrd/; firm /fɝm/ – farm /fɑrm/; burn /bɝn/ – barn /bɑrn/; *IT:* server /ˈsɝvɚ/, framework /ˈfreɪmwɝk/.
- **Azure:** **hard** (/ɝ/ and /ɚ/ are separate symbols) [3].

### G6. /oʊ/, /ɔ/, /ɑ/ merged into Polish [o] — **priority: medium–high**
- **Error:** monophthongising diphthongs (*don't* as [dont], *near*) and a diphthong where there is none (*saw* as [sow]) [24]; /ɔ/ as [o] or [ow] [14] (S). Also GA /ɑ/ spelled "o" (*hot*, *lock*) read as [o].
- **Rationale:** /ɔ/–/oʊ/ has high FL in Catford and Brown [8] (S); /ɔ/–/oʊ/ in Gilner's ranking [12]. In some GA /ɑ/ and /ɔ/ merge (cot–caught), so the contrast with /oʊ/ matters more.
- **Examples:** coat /koʊt/ – caught /kɔt/; low /loʊ/ – law /lɔ/; won't /woʊnt/ – want /wɑnt/; boat /boʊt/ – bought /bɔt/; hole /hoʊl/ – hall /hɔl/.
- **Azure:** **hard** [3].

### G7. /ʌ/ (and spelling errors around it) — **priority: medium**
- **Error:** /ʌ/ perceived as Polish [a] [13]; per other descriptions also [u] or [o] [14] (S). The biggest problem is spelling: *country* [ˈkawntri], *come*, *month* [24].
- **Rationale:** /ɛ/–/ʌ/ in Gilner's ranking [12]; Polish [a] is fairly close to GA /ʌ/, so quality alone weighs less than spelling pronunciation.
- **Examples:** cup /kʌp/ – cop /kɑp/; luck /lʌk/ – lock /lɑk/; bug /bʌg/ – bag /bæg/; color /ˈkʌlɚ/; *IT:* debug /diˈbʌg/.
- **Azure:** **hard** [3].

### G8. /ŋ/ with added [k]/[g] — **priority: medium**
- **Error:** /ŋ/ with an extra [k] or [g] (*singing*, *strong*) [14] (S).
- **Rationale:** LFC core (consonants) [6]; FL of /n/–/ŋ/ not verified. An added [g] rarely confuses words, but it is very audible and common.
- **Examples:** sin /sɪn/ – sing /sɪŋ/; thin /θɪn/ – thing /θɪŋ/; ban /bæn/ – bang /bæŋ/; singer /ˈsɪŋɚ/ (no [g]); *IT:* string /strɪŋ/, logging /ˈlɔgɪŋ/.
- **Azure:** **hard** (an added /g/ should come out as `Insertion`/lower score; /ŋ/ has its own symbol) [1][3].

### G9. /w/–/v/ — **priority: medium (mainly IT vocabulary)**
- **Error:** the Polish letter "w" = [v]; in words known from spelling (*Windows*, *web*, *wiki*) Poles say [v]. Conversely, less often, [w] for /v/ (hypercorrection). Mechanism: author's observation, no primary source. Tergujeff lists /w/–/v/ among high-FL contrasts [10] (S).
- **Examples:** wet /wɛt/ – vet /vɛt/; west /wɛst/ – vest /vɛst/; wine /waɪn/ – vine /vaɪn/; *IT:* Windows /ˈwɪndoʊz/, web /wɛb/.
- **Azure:** **hard** [3].

### G10. Schwa and reduction in unstressed syllables — **priority: medium**
- **Error:** full vowels in place of /ə/ (Polish has no qualitative reduction) [13][14].
- **Rationale:** Ghosh and Levis: loss of intelligibility from wrong word stress comes mainly from a change in vowel quality [19]. LFC does not require weak forms [6].
- **Examples:** about /əˈbaʊt/; computer /kəmˈpjutɚ/; problem /ˈprɑbləm/; parameter /pəˈræmətɚ/; method /ˈmɛθəd/.
- **Azure:** **hard** for schwa within a word (/ə/ has its own symbol; a documentation example shows /ə/ in NBest instead of /ɛ/) [1][3]. For weak forms of function words see R2.

### G11. /θ ð/ — **priority: low–medium**
- **Error:** replacement by [f s t v z d] [14] (S); /θ/ + /s/ clusters (*strengths*, *months*) are among the hardest spots even for advanced learners (12% correct) [23].
- **Rationale:** outside LFC [6][7]; /f/–/θ/ has the lowest FL in Brown [10] (S); /θ/→/s/, /ð/→/z/ errors did not lower intelligibility [11]. Very common and audible, so not zero.
- **Examples:** think /θɪŋk/ – sink /sɪŋk/; three /θri/ – tree /tri/; thin /θɪn/ – fin /fɪn/; they /ðeɪ/ – day /deɪ/; *IT:* thread /θrɛd/, method /ˈmɛθəd/.
- **Azure:** **hard**, but Microsoft confirmed an unstable /θ/ score in some sequences (*thigh*) [4].

### G12. /ʊ/–/u/ — **priority: low**
- **Error:** one Polish [u] for both.
- **Rationale:** low FL (below rank 4 in Brown) [9] (S).
- **Examples:** full /fʊl/ – fool /ful/; pull /pʊl/ – pool /pul/; look /lʊk/ – Luke /luk/; *IT:* push /pʊʃ/, input /ˈɪnpʊt/.
- **Azure:** **hard** [3].

### G13. Other features of a Polish accent — **priority: low**
- **/r/:** trilled or tapped [r] instead of GA [ɹ] [14] (S). LFC requires post-vocalic /r/ to be present, not its quality [7]; GA is rhotic, so Polish pronunciation of post-vocalic /r/ is an advantage here. Azure: **hard** only for the presence of /ɹ/; quality indicative.
- **Dark /l/:** Polish clear [l] [14] (S); outside LFC [7]. Azure: no symbol, **not measured** [3].
- **"Hard" /ʃ ʒ tʃ dʒ/ and dental /t d/:** [14] (S); FL of /tʃ/–/dʒ/ low [9]. Azure: indicative only (same symbols).
- **/h/ as [x]:** author's observation; low impact.

## 4. Word stress

### A1. Stress in the wrong place — **priority: medium**
- **Error:** in Polish students, errors shift stress mainly to the left, onto the first syllable; words stressed on the second syllable fare worst (*computer*, *professor*, *develop*, *determine*); no consistent transfer of Polish penultimate stress was found [17]. Often misstressed: *area*, *event*, *success*, *professor*, *computer* [17]. Poles are poor at consciously detecting wrong stress ("stress deafness") [18]. Advanced learners have fewer stress problems than intermediate ones [23].
- **Rationale:** LFC considers word stress unnecessary [6][7]. Listener research shows, however, that wrong stress harms intelligibility mainly when it changes vowel quality; shifting right hurts more than shifting left (Field 2005, described in [19]) [19]. Conclusion: practise stress together with schwa (G10), especially in long IT words.
- **Examples:** deVELop /dɪˈvɛləp/ (not *DEvelop*); comPUter /kəmˈpjutɚ/; paRAMeter /pəˈræmətɚ/; reCORD (v.) /rɪˈkɔrd/ – REcord (n.) /ˈrɛkɚd/; aNALysis /əˈnæləsɪs/.
- **Azure:** **Indicative Measure**. The syllable result has no stress marker [1]; stress only feeds the overall `ProsodyScore` [1][2]. The phoneme score helps indirectly: wrong stress usually turns /ə/ into a full vowel, which Azure catches hard (G10). Qualitative feedback: model, shadowing, self-assessment, Claude's comment (per the error-catalogue ticket).

## 5. Rhythm and weak forms

### R1. Syllable-timed instead of stress-timed rhythm — **priority: low**
- **Error:** all syllables of similar length and weight; no reduction [13][14].
- **Rationale:** stress-timed rhythm outside LFC [6][7]; Rojczyk and Porzuczek do not consider rhythm a mandatory element of teaching [13].
- **Examples:** *I WANT to GO to the OFfice* (function words short); *WHAT do you THINK*; *SEND it to me*.
- **Azure:** **Indicative Measure** (`ProsodyScore`, partly `FluencyScore`) [1].

### R2. Full forms of function words — **priority: low–medium**
- **Error:** for advanced Poles, not stressing function words is easy, but reducing vowel quality (/tə/, /ən/, /əv/) is inconsistent [20].
- **Rationale:** outside LFC; overusing weak forms may even harm intelligibility [7] (S). Important mainly for fluency and listening comprehension.
- **Examples:** to /tə/, for /fɚ/, and /ən/, of /əv/, can /kən/ (*I can do it*); *a cup of coffee* /ə ˈkʌp əv ˈkɔfi/.
- **Azure:** **Indicative Measure**. The docs do not say whether the reference for *to*, *of* assumes the weak or strong form; to check on test recordings.

## 6. Connected speech

### M1. Glottal stop instead of linking — **priority: medium**
- **Error:** Polish insertion of a glottal stop before a vowel-initial word (*George [ʔ]often*); Schwartz links it with final devoicing and proposes linking (the final consonant as the onset of the next syllable) as a teaching goal [15].
- **Rationale:** assimilation itself is outside LFC [6], but linking supports G2 (LFC core). Porzuczek divides errors into global (whole utterances) and local (single words); he recommends teaching global errors through rules [26].
- **Examples:** *check it out* /tʃɛk ɪt aʊt/; *log in* /lɔg ɪn/; *an issue* /ən ˈɪʃu/; *find out* /faɪnd aʊt/; *pick it up*.
- **Azure:** **Indicative Measure**. No glottal-stop symbol [3]; indirectly `UnexpectedBreak` and `FluencyScore` [1], and with linking, preserved voicing of /d g/ (G2) is hard.

### M2. Assimilation and elision — **priority: low**
- **Error:** no assimilation, elision or weak forms in production; teaching through Negotiation of Form worked better than lecturing [21].
- **Rationale:** outside LFC [6][7]. Matters more for listening than for the learner's intelligibility.
- **Examples:** *did you* [dɪdʒu]; *want to* [ˈwɑnə]; *next day* [nɛks deɪ]; *handbag* [ˈhæmbæg].
- **Azure:** **Indicative Measure** (the dictionary reference may penalise assimilated forms; to check).

## 7. Intonation (trimmed)

### I1. Sentence stress (nuclear stress) in the wrong place — **priority: medium–high**
- **Error:** sentence stress on the last word by habit or on already-known information; no contrastive stress. No primary research on Poles in the sources read; Rojczyk and Porzuczek consider prosodic errors the main source of misunderstanding and hard to teach [13].
- **Rationale:** sentence and contrastive stress are LFC core [6][7].
- **Examples:** *I said the TEST server, not PROD*; *It's not a BUG, it's a FEATURE*; *I don't KNOW* vs *I don't know HIM*; *Did you deploy it? – I DID deploy it.*
- **Azure:** **Indicative Measure** (no per-word measurement; only `ProsodyScore`) [1]. Qualitative feedback.

### I2. Narrow pitch range, monotony — **priority: low–medium**
- **Error:** Polish speech in formal settings varies less in pitch; the weakest student in a study used a pitch accent in about every third intonation phrase [22].
- **Rationale:** tone movement outside LFC [6][7]; matters for the impression of engagement (presentations, meetings).
- **Examples:** yes/no questions (*Is it ready?* ↗) vs wh-questions (*When is the release?* ↘); lists (*dev ↗, staging ↗ and prod ↘*).
- **Azure:** **Indicative Measure**: the `Monotone` flag for the whole utterance [1].

## 8. Catalogue summary table

| Code | Item | Priority | LFC | FL | Azure |
|---|---|---|---|---|---|
| G1 | Aspiration /p t k/ | high | core | high | indicative |
| G2 | Final devoicing + length | high | core | high | hard (phoneme) / indic. (length) |
| G3 | /ɪ/–/i/ | high | core (length) | high | hard |
| G4 | /æ/–/ɛ/ | high | outside (quality) | high | hard |
| G5 | /ɝ/ NURSE | high | core | – | hard |
| G6 | /oʊ/–/ɔ/–/ɑ/ | medium–high | outside (quality) | high (/ɔ/–/oʊ/) | hard |
| I1 | Sentence stress | medium–high | core | – | indicative |
| G7 | /ʌ/ + spelling | medium | outside | medium | hard |
| G8 | /ŋ/ + [g] | medium | core | ? | hard |
| G9 | /w/–/v/ | medium | core | high per [10] | hard |
| G10 | Schwa | medium | outside | – | hard |
| A1 | Word stress | medium | outside | – | indicative |
| M1 | Linking vs glottal stop | medium | (supports core) | – | indicative |
| G11 | /θ ð/ | low–medium | outside | low | hard (unstable) |
| R2 | Weak forms | low–medium | outside | – | indicative |
| I2 | Pitch range | low–medium | outside | – | indicative |
| G12 | /ʊ/–/u/ | low | outside | low | hard |
| R1 | Rhythm | low | outside | – | indicative |
| M2 | Assimilation, elision | low | outside | – | indicative |
| G13 | /r/, dark /l/, /ʃ tʃ/, /h/ | low | outside / partly | low | indic. / not measured |

Note for the diagnosis (audit ticket): the "Priority" column is the starting value; in the profile it is multiplied by how often the learner makes the error.

## 9. Starter Word List

Sources: [24] = Szpyra-Kozłowska and Stasiak's list of 50 words (with the erroneous Polish pronunciation from the article), [23] = test of advanced students, [17] = Porzuczek and Rojczyk's stress test. Unmarked = own selection using the same mechanisms (spelling, Polish loanword, stress, catalogue items); treat as a hypothesis to check in the diagnosis. IPA in Azure en-US symbols; flap noted in brackets.

### IT (24)

| Word | GA IPA | Typical error | Code |
|---|---|---|---|
| data | /ˈdeɪtə/ ([ˈdeɪɾə]) | [ˈdata] from Polish | G4/spelling |
| database | /ˈdeɪtəbeɪs/ | [ˈdatabejs] | spelling |
| cache | /kæʃ/ | [keʃ], [kaʃ], [ˈkaʃe] | G4 |
| Linux | /ˈlɪnəks/ | [ˈlinuks] | G3, G10 |
| Azure | /ˈæʒɚ/ | [aˈzur], [ˈejdʒur] | G4, G5 |
| width | /wɪdθ/ | [vit], [wit] | G9, G2, G11 |
| height | /haɪt/ | [xejt] | spelling |
| suite | /swit/ | [sjut], [sujt] | spelling |
| queue | /kju/ | [kweu], [kwi] | spelling |
| router | /ˈraʊtɚ/ (also /ˈrutɚ/) | [ˈruter] with a trilled "r" | G5 |
| server | /ˈsɝvɚ/ | [ˈserver] | G5 |
| framework | /ˈfreɪmwɝk/ | [ˈfrejmwork] | G5 |
| developer | /dɪˈvɛləpɚ/ | [ˈdevɛloper] (stress shifted left) [17] | A1, G10 |
| deploy | /dɪˈplɔɪ/ | [ˈdiplɔj] | A1 |
| parameter | /pəˈræmətɚ/ | [paraˈmetr] | A1, G10 |
| analysis | /əˈnæləsɪs/ | [anaˈlizis] | A1, G4 |
| repository | /rɪˈpɑzətɔri/ | [repoˈzitori] | A1 |
| method | /ˈmɛθəd/ | [ˈmetot] | G11, G2, G10 |
| thread | /θrɛd/ | [fret], [tret] | G11, G2 |
| authentication | /ɔˌθɛntɪˈkeɪʃən/ | [awtentiˈkejʃn] | G11, spelling |
| Windows | /ˈwɪndoʊz/ | [ˈvindows] | G9, G6, G2 |
| debug | /diˈbʌg/ | [ˈdebak] | A1, G7, G2 |
| integer | /ˈɪntɪdʒɚ/ | [ˈinteger] with [g] | spelling |
| variable | /ˈvɛriəbəl/ | [variˈejbl] | spelling, A1 |

### Everyday (28)

| Word | GA IPA | Typical error | Code / source |
|---|---|---|---|
| said | /sɛd/ | [sejt] | spelling, G2 [24] |
| says | /sɛz/ | [sejs] | spelling [24] |
| foreign | /ˈfɔrən/ | [foˈrejn] | spelling, A1 [24] |
| comfortable | /ˈkʌmftɚbəl/ | [komforˈtejbl] | spelling, A1 [24] |
| vegetables | /ˈvɛdʒtəbəlz/ | [vedʒeˈtejbls] | spelling, A1 [24] |
| colonel | /ˈkɝnəl/ | [koˈlonel] | spelling [24] |
| work | /wɝk/ | [work] | G5 [24] |
| walk | /wɔk/ | [wolk] | spelling, G6 [24] |
| nurse | /nɝs/ | [nars] | G5 [24] |
| country | /ˈkʌntri/ | [ˈkawntri] | G7 [24] |
| climate | /ˈklaɪmət/ | [ˈklajmejt] | G10 [24] |
| captain | /ˈkæptən/ | [ˈkeptejn] | G4, G10 [24] |
| ancient | /ˈeɪnʃənt/ | [ˈenʃent] | spelling [24] |
| lettuce | /ˈlɛtəs/ ([ˈlɛɾəs]) | [ˈletjus] | G10 [24] |
| steak | /steɪk/ | [stik] | spelling [24] |
| sweat | /swɛt/ | [swit] | spelling [24] |
| don't | /doʊnt/ | [dont] | G6 [24] |
| saw | /sɔ/ | [sow] | G6 [24] |
| certificate | /sɚˈtɪfɪkət/ | [serˈtifikejt] | G5, G10 [24] |
| surface | /ˈsɝfəs/ | [ˈserfejs] | G5, G10 [24] |
| ceiling | /ˈsilɪŋ/ | vowels [i]–[i] levelled, [g] at the end | G3, G8 [23] |
| strengths | /strɛŋkθs/ | simplified cluster | G11 [23] |
| event | /ɪˈvɛnt/ | [ˈivent] | A1 [17] |
| success | /səkˈsɛs/ | [ˈsukses] | A1, G10 [17] |
| area | /ˈɛriə/ | [aˈrea] | A1, spelling [17] |
| determine | /dɪˈtɝmɪn/ | [ˈdetermajn] | A1, G5 [17] |
| receipt | /rɪˈsit/ | [reˈsipt] | spelling (silent letter) |
| Wednesday | /ˈwɛnzdeɪ/ | [ˈwednezdej] | spelling, G9 |

### Everyday, added 2026-12-23 (88, only for reviews)

Łukasz asked for more words outside IT. 33 come from two studies, checked in the full texts:

- [24]: the rest of the 50 test words that are not names and are useful on their own. The typical errors are the article's (*mountain* is there as *mountains*). Left out: *separate*, because a card with one word cannot show whether the adjective or the verb is meant.
- [27]: Polish English-studies students read *old* correctly in 6% of cases, *comb* 9%, *southern* 23%, *above* 29%, *dough* and *accurate* 34%, *abroad*, *knowledge* and *pronounce* 38%, *thousand* 42%, *world* 53%; 20% recognised the correct *pint*. The article does not transcribe most of these errors, so the ones below are expected errors.

The other 55, without a number, are own selection using the same mechanisms, with expected errors. IPA comes from the lexicon. None of them is said in diagnoses, so the diagnosis stays as long as it was and its results stay comparable.

| Word | GA IPA | Typical error | Code / source |
|---|---|---|---|
| comb | /koʊm/ | [komp] | G6/spelling [27] |
| clothes | /kloʊðz/ | [ˈklowdzis] | G6/G11/spelling |
| recipe | /ˈrɛsəpi/ | [reˈsajp] | spelling |
| doubt | /daʊt/ | [dawpt] | spelling |
| debt | /dɛt/ | [dept] | spelling |
| pint | /paɪnt/ | [pint] | spelling [27] |
| thousand | /ˈθaʊzənd/ | [ˈtawzent] | G2/G10/G11 [27] |
| southern | /ˈsʌðɚn/ | [ˈsawtern] | G5/G7/G11/spelling [27] |
| world | /wɝld/ | [world] | G5 [27] |
| knowledge | /ˈnɑlɪdʒ/ | [ˈnowletʃ] | G2/spelling [27] |
| half | /hæf/ | [half] | G4/spelling |
| salmon | /ˈsæmən/ | [ˈsalmon] | G4/G10/spelling |
| island | /ˈaɪlənd/ | [ˈisland] | spelling |
| muscle | /ˈmʌsəl/ | [ˈmuskul] | G7/spelling |
| stomach | /ˈstʌmək/ | [ˈstomatʃ] | G7/G10/spelling |
| tongue | /tʌŋ/ | [tonk] | G7/G8/spelling |
| blood | /blʌd/ | [blut] | G2/G7/spelling |
| bury | /ˈbɛri/ | [ˈburi] | spelling |
| busy | /ˈbɪzi/ | [ˈbuzi] | spelling |
| women | /ˈwɪmən/ | [ˈwumen] | G3/spelling |
| honest | /ˈɑnəst/ | [ˈxonest] | spelling |
| hour | /ˈaʊɚ/ | [ˈxawer] | spelling |
| bear | /bɛr/ | [bir] | spelling |
| heard | /hɝd/ | [hirt] | G2/G5/spelling |
| early | /ˈɝli/ | [ˈerli] | G5 |
| bird | /bɝd/ | [bert] | G2/G5 |
| purpose | /ˈpɝpəs/ | [ˈpurpows] | G5/G10/spelling |
| private | /ˈpraɪvət/ | [ˈprajvejt] | G10 |
| necessary | /ˈnɛsəˌsɛri/ | [neseˈsari] | A1 |
| village | /ˈvɪlɪdʒ/ | [ˈvilejtʃ] | G2/spelling |
| average | /ˈævɚɪdʒ/ | [ˈaverejtʃ] | G2/G4/spelling |
| mountain | /ˈmaʊntən/ | [mowtajn] | G10/spelling [24] |
| certain | /ˈsɝtən/ | [ˈsertejn] | G5/G10/spelling |
| famous | /ˈfeɪməs/ | [ˈfejmows] | G10 |
| chocolate | /ˈtʃɔklət/ | [tʃokoˈlejt] | A1/G10/spelling |
| interesting | /ˈɪntrəstɪŋ/ | [interˈestink] | A1/G8 |
| hotel | /hoʊˈtɛl/ | [ˈxotel] | A1/G6 |
| police | /pəˈlis/ | [ˈpolis] | A1/G10 |
| idea | /aɪˈdiə/ | [ˈidea] | A1/spelling |
| museum | /mjuˈziəm/ | [ˈmuzeum] | A1/spelling |
| theater | /ˈθiətɚ/ | [teˈater] | A1/G5/G11/spelling |
| vehicle | /ˈvihɪkəl/ | [veˈxikl] | A1/spelling |
| psychology | /saɪˈkɑlədʒi/ | [psixoˈlogi] | A1/spelling |
| opposite | /ˈɑpəzət/ | [ˈopozajt] | G10/spelling [24] |
| engine | /ˈɛndʒən/ | [ˈendʒajn] | spelling |
| promise | /ˈprɑməs/ | [ˈpromajs] | spelling |
| purchase | /ˈpɝtʃəs/ | [ˈpurtʃejs] | G5/G10/spelling |
| aisle | /aɪl/ | [ejsl] | spelling |
| sword | /sɔrd/ | [sword] | spelling |
| listen | /ˈlɪsən/ | [ˈlisten] | G10/spelling |
| castle | /ˈkæsəl/ | [ˈkastel] | G4/G10/spelling [24] |
| iron | /ˈaɪɚn/ | [ˈajron] | G5/spelling |
| daughter | /ˈdɔtɚ/ | [ˈdawter] | G5/G6/spelling |
| laugh | /læf/ | [lawf] | G4/spelling |
| fruit | /frut/ | [fruit] | spelling |
| juice | /dʒus/ | [dʒujs] | spelling |
| won't | /woʊnt/ | [wont] | G6 |
| both | /boʊθ/ | [bof] | G6/G11 |
| month | /mʌnθ/ | [monf] | G7/G11/spelling |
| oven | /ˈʌvən/ | [ˈoven] | G7/G10/spelling |
| front | /frʌnt/ | [front] | G7/spelling |
| calm | /kɑm/ | [kalm] | spelling |
| allergy | /ˈælɚdʒi/ | [aˈlerdʒi] | A1/G4/G5 |
| photographer | /fəˈtɑgrəfɚ/ | [fotoˈgrafer] | A1/G5/G10 |
| dead | /dɛd/ | [dit] | G2/spelling [24] |
| soup | /sup/ | [sowp] | spelling [24] |
| their | /ðɛr/ | [dej] | G11/spelling [24] |
| examine | /ɪgˈzæmɪn/ | [ˈegzemajn] | A1/G4/spelling [24] |
| meadow | /ˈmɛdoʊ/ | [ˈmidow] | spelling [24] |
| capable | /ˈkeɪpəbəl/ | [keˈpejbl] | A1/G10/spelling [24] |
| preface | /ˈprɛfəs/ | [preˈfejs] | A1/G10/spelling [24] |
| author | /ˈɔθɚ/ | [ˈawtor] | G5/G6/G11/spelling [24] |
| butcher | /ˈbʊtʃɚ/ | [ˈbatʃer] | G5/spelling [24] |
| lawyer | /ˈlɔjɚ/ | [ˈlajer] | G5/G6/spelling [24] |
| favorite | /ˈfeɪvɚɪt/ | [ˈfeverit] | G10/spelling [24] |
| damaged | /ˈdæmədʒd/ | [deˈmejtʃt] | A1/G2/G4/spelling [24] |
| dangerous | /ˈdeɪndʒɚəs/ | [ˈdendʒerows] | G5/G10/spelling [24] |
| wolf | /wʊlf/ | [wolf] | spelling [24] |
| occur | /əˈkɝ/ | [oˈkjur] | G5/G10/spelling [24] |
| instead | /ɪnˈstɛd/ | [inˈstit] | G2/spelling [24] |
| journey | /ˈdʒɝni/ | [ˈdʒurnej] | G5/spelling [24] |
| radar | /ˈreɪdɑr/ | [ˈradar] | spelling [24] |
| old | /oʊld/ | [old] | G6 [27] |
| above | /əˈbʌv/ | [eˈbow] | G7/spelling [27] |
| abroad | /əˈbrɔd/ | [eˈbrowt] | G2/G6/spelling [27] |
| accurate | /ˈækjɚət/ | [ˈakjurejt] | G4/G10/spelling [27] |
| dough | /doʊ/ | [dof] | G6/spelling [27] |
| pronounce | /prəˈnaʊns/ | [proˈnons] | G10/spelling [27] |

## Open questions (to check at build time)

1. **Aspiration (G1):** whether missing aspiration lowers the /p t k/ score or gives /b d g/ in NBest. Without that, G1 is only indicative despite its high priority. Test: 10 recordings of *pin/bin*, *town/down* with and without aspiration.
2. **Weak forms (R2) and assimilation (M2):** whether Azure's reference for *to*, *of*, *can* assumes the weak form; whether assimilated forms are penalised.
3. **Vowel length (G2, G3):** whether the `Duration` ratio of a vowel before /d/ and /t/ can be used as a measure; no norm from Microsoft.
4. **Brown's ranks:** exact numbers for /w/–/v/, /n/–/ŋ/, /ʌ/–/ɑ/ not verified in the original (Brown 1988/1991 unavailable).
5. **IT words:** no primary research found on Poles' pronunciation of IT vocabulary; the IT list is a hypothesis for the audit's diagnosis to confirm or reject.

## Sources

1. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment (Microsoft, Pronunciation Assessment docs)
2. https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/pronunciation-assessment/transparency-note-pronunciation-assessment (Microsoft, Transparency Note)
3. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-ssml-phonetic-sets (Microsoft, phonetic sets; content read from the mirror https://docs.azure.cn/en-us/ai-services/speech-service/speech-ssml-phonetic-sets)
4. https://learn.microsoft.com/en-us/answers/questions/5707709/azure-speech-pronunciation-assessment-word-and-pho (Microsoft Q&A, Microsoft moderator answer; forum)
5. https://eprints.soton.ac.uk/46170/ (Jenkins 2002, *Applied Linguistics* 23(1), description and abstract)
6. https://pedagogie-archive.ac-orleans-tours.fr/fileadmin/user_upload/anglaisLP/dossier_ressources/global_english_teaching_pronunciation.pdf (Jenkins, "Global English and the teaching of pronunciation", author's text)
7. https://en.wikipedia.org/wiki/Lingua_Franca_Core (S; summarises Jenkins 2002, pp. 96–98, and the critique)
8. https://www.frontiersin.org/articles/10.3389/fcomm.2021.627378 (S; Sewell 2021, describes Catford, Brown, Munro and Derwing 2006)
9. http://www.pronunciationforteachers.com/uploads/6/0/5/9/60596853/key_concepts_functional_load_asewell.pdf (S; Sewell 2018, describes Brown's ranks)
10. https://jyx.jyu.fi/bitstreams/d793bd16-25bd-445a-82dc-67047df25cd7/download (S regarding Brown; Tergujeff 2022)
11. https://discovery.ucl.ac.uk/id/eprint/10079887/1/LTR2019.pdf (Suzukida and Saito, *Language Teaching Research*)
12. https://core.ac.uk/download/235243802.pdf (Gilner and Morales, FL for the 10,000 most frequent words)
13. https://core.ac.uk/download/477999735.pdf (Rojczyk and Porzuczek 2019, teaching pronunciation to Polish English-studies students)
14. https://cejsh.icm.edu.pl/cejsh/element/bwmeta1.element.ojs-doi-10_25312_2391-5137_17_2022_17agb/c/articles-2191876.pdf.pdf (S regarding the error catalogue; Gralińska-Brawata 2022, after Sobkowiak 2004 and Śpiewak and Gołębiowska 2001)
15. https://dspace.uni.lodz.pl/handle/11089/9643 (Schwartz 2012, glottal stop and devoicing in Polish English)
16. https://core.ac.uk/download/197748921.pdf (Porzuczek 2012, timing; theoretical part)
17. https://czasopisma.uni.lodz.pl/research/article/download/2985/2596/10163 (Porzuczek and Rojczyk 2017, word stress in Poles)
18. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3485581/ (Domahs et al. 2012, "stress deafness" in Poles)
19. https://www.frontiersin.org/articles/10.3389/fcomm.2021.628780 (Ghosh and Levis 2021; S regarding Field 2005)
20. https://czasopisma.uni.lodz.pl/research/article/download/6408/6024/17834 (Barańska and Zając 2014, weak forms)
21. https://doi.org/10.1515/rela-2016-0024 (Kul 2016, teaching connected speech in a Polish classroom)
22. https://czasopisma.uni.lodz.pl/research/article/download/21535/21368/50486 (Klimczak-Pawlak and Waniek-Klimczak 2023, pitch accent)
23. https://czasopisma.uni.lodz.pl/research/article/download/7918/7806/20165 (Szpyra-Kozłowska 2012, mispronounced words in advanced learners)
24. https://czasopisma.uni.lodz.pl/research/article/download/8288/8195/21374 (Szpyra-Kozłowska and Stasiak 2010, "From focus on sounds to focus on words")
25. https://hrcak.srce.hr/file/244993 (S; Josipović Smojver, review of Szpyra-Kozłowska *Pronunciation in EFL Instruction*)
26. https://rd.springer.com/chapter/10.1007/978-3-319-11092-9_10 (Porzuczek 2015, global and local errors; abstract only, based on Sobkowiak's 2001 list)
27. https://czasopisma.uni.lodz.pl/research/article/download/2351/1970/8484 (Nowacka 2016, "English spelling among the top priorities in pronunciation teaching"; words from Sobkowiak's list)
