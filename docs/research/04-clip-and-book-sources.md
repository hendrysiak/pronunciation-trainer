# Research 04: examples from real recordings and books with audio. Sources, licences, synchronisation

Ticket: [Where do we get real-recording examples and books to read?](https://github.com/hendrysiak/pronunciation-trainer/issues/5)
Date: 2026-12-16. Primary sources: terms, documentation and statutes. Every claim has a link.
Disclaimer: this is not legal advice. For monetisation, consult a lawyer.

## TL;DR

- **PlayPhrase.me has no API, neither free nor paid**, and forbids commercial use of clips. Legally we can only link to the site.
- **YouGlish** has an official widget and JS API. Commercial use (including ad revenue) and use in a mobile app require explicit permission or a paid plan. Content may not be cached.
- **Cutting clips from YouTube ourselves is forbidden** by the YouTube API policy: no downloading content and no separating the audio track from the video.
- **Books:** best to combine text from **Standard Ebooks** (CC0) with audio from **LibriVox** (public domain, also for commercial use). First filter out titles protected in the EU. The rule there is author's life + 70 years, not the US "96 years from publication" rule.
- **Synchronisation:** whisperX (BSD-2) gives timestamps for individual words. aeneas (AGPL, last release 2017) is enough for sentences. The `forced_align` API in torchaudio is being retired.

---

## 1. Pronunciation examples from real recordings

### 1.1 PlayPhrase.me

| Aspect | Status | Source |
|---|---|---|
| API | None. The policy says outright there is no "public or private API access, either free or paid" | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Purpose | Education and research. Clips are usually a few seconds, at most about 8 s, each linking to IMDb | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Commercial | No sale or licensing of material. Clips may not be sold, licensed or redistributed as standalone libraries | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Downloading | A user may download a clip marked "for personal and educational use only". Sharing allowed only non-commercially | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Legal basis | US fair use (§107). The site removes content on a DMCA notice within about 24 h | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Embedding | The policy says nothing about it | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |

**Conclusion:** PlayPhrase is usable only as an external "see this phrase in films" link that the user opens themselves. Scraping, downloading clips into the app or building a database on them is ruled out. Clips come from films, so the rights belong to studios, and PlayPhrase's defence rests on US fair use. That does not carry over to our app or to Polish law. The Polish equivalents are the right of quotation (art. 29) and educational use by educational institutions (art. 27), both narrow ([Polish Copyright Act, ELI text](https://eli.gov.pl/api/acts/DU/1994/83/text.html)).

### 1.2 YouGlish

**Technically** ([JS API docs](https://youglish.com/api/doc/js-api), [widget](https://ar.youglish.com/api/doc/widget)):
- Script `https://youglish.com/public/emb/widget.js`, then `new YG.Widget(...)` and `widget.fetch(query, "english", accent)`.
- Available English accents: `us`, `uk`, `aus`, `ca`, `ie`, `sco`, `nz`. `us` matches our General American model.
- Events: `onCaptionChange` (returns the caption text with the phrase marked), `onVideoChange`, `onFetchDone` and others. Enough for a "listen to how native speakers say it at IT conferences" exercise.
- The partner key is set with `YG.setParnterKey(key)` (spelled that way in the docs). YouGlish issues it.
- The docs state that **commercial use requires explicit permission** from YouGlish, as does **use in a mobile app**. Above 1 million views a day you must get in touch. You must also link YouTube's terms and Google's privacy policy.

**Terms** ([YouGlish API Terms](https://youglish.com/api/terms)):
- The licence is "limited, non-exclusive, non-transferable, revocable" (5.1). A standalone pronunciation-search product needs prior permission (6.2).
- Commercial use is allowed only when covered by a purchased plan (5.2). Any payment counts as commercial, **including ad revenue** (1.3).
- The monthly fee depends on the plan, as do query limits (8, 17). Payments are non-refundable (18.1). I did not verify concrete prices because the pricing page was not in the results.
- **No systematic copying or downloading** (7.1.1) and **no caching**, except the user's session cache (7.1.2).
- Users must be told the content is copyrighted (15.2), and the YouGlish origin may not be hidden (7.1.6).
- We also accept YouTube's terms (3).

### 1.3 YouTube directly (the "let's build our own YouGlish" variant)

[YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies):
- Without YouTube's written permission you may not "download, import, backup, cache, or store copies" of audiovisual content or make it available offline (III.E.1).
- You may not "separate, isolate, or modify the audio or video components" (III.I.7) nor modify or block the player (III.I.6).

[Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality): the player must be at least 200×200 px, may not be covered or overlaid, and autoplay is allowed only when more than half of the player is visible.

**Conclusion:** cutting audio alone from YouTube for exercises (e.g. to shadow a fragment) is forbidden. At most the official player may be embedded unchanged, with start and end parameters. YouGlish is in practice a ready, legal layer over that mechanism.

### 1.4 An alternative under our control: a corpus of public-domain recordings

LibriVox recordings are in the public domain and may be used freely, including commercially, with cutting and remixing ([LibriVox wiki: Copyright and Public Domain](https://wiki.librivox.org/index.php/Copyright_and_Public_Domain)). Running them through whisperX (section 3) gives an index of words and phrases with timestamps. Then many different voices can be played for a word or phrase, with no licence limits and no internet.
Downsides: it is read speech, not spontaneous, with almost no IT or meeting vocabulary. Narrators' accents are mixed, so GA narrators must be picked by hand (own judgement, not verified by a source).

---

## 2. English books with audio (Ewa style)

**Reference point:** per its App Store description, EWA has over 10,000 books with audio, level-based selection and tap-to-translate with adding to a "to learn" list ([EWA, App Store PL](https://apps.apple.com/pl/app/id1200778841?l=en-gb)). The description does not say whether text is synced with audio.

### 2.1 Texts

**Standard Ebooks** ([Standard Ebooks and the public domain](https://standardebooks.org/about/standard-ebooks-and-the-public-domain)):
- Their own contribution (proofreading, markup, covers) is dedicated to the public domain under **CC0 1.0**, for entire ebook files.
- Texts are "thought to be in the public domain in the United States", so status outside the US is not guaranteed.
- Bulk downloads and feeds exist (links in the footer, details not verified).
- Practical advantage: clean, corrected XHTML text, easy to split into sentences.

**Project Gutenberg** ([licence](https://www.gutenberg.org/policy/license.html), [Terms of Use](https://gutenberg.org/policy/terms_of_use)):
- For works free in the US the text may be used freely, including commercially, **provided all references to "Project Gutenberg" are removed** (1.C). Whoever keeps the name and charges fees pays **20% of gross profits** (1.E.8).
- The licence is written for US law. Outside the US, check local law (1.D).
- The site is "intended for human users only", and bots get IP blocks. For more than about 100 books a day use mirrors and the offline catalogue. High-traffic apps should host their own catalogue.

### 2.2 Audio: LibriVox

[LibriVox wiki: Copyright and Public Domain](https://wiki.librivox.org/index.php/Copyright_and_Public_Domain):
- Narrators dedicate their recordings to the public domain. Commercial use is explicitly allowed, and attribution is not required (though appreciated).
- LibriVox follows US law. It accepts texts published at least 96 years ago, US government texts and texts PG considers free.
- It **does not guarantee** status outside the US. In "life + 50/70 years" countries a work may still be protected. Translations and editions have their own protection.
- API: LibriVox announced an API rebuild and points to a forum thread ([2013 post](https://librivox.org/2013/01/26/calling-app-developers-testing-new-librivox-api/)). I did not verify the current endpoint in a primary source, so check the forum thread before implementing.

### 2.3 ⚠️ Copyright: US vs Poland and the EU (the most important constraint)

- In the EU, economic copyright lasts **for the author's life and 70 years after death**, regardless of publication date ([Directive 2006/116/EC, art. 1](https://eur-lex.europa.eu/eli/dir/2006/116/oj/pol)). The Polish Act implements the directive. The original 1994 wording of art. 36 said 50 years ([1994 Act text](https://eli.gov.pl/api/acts/DU/1994/83/text.html)); 70 now applies under the directive.
- The US criterion, publication at least 96 years ago (LibriVox wiki above), and the EU criterion (life + 70) **do not coincide**. Illustrative example: a 1926 novel by an author who died in 1961 is free in the US but protected in the EU until the end of 2031.
- The app serves content to learners in Poland, so **every title must meet both criteria**: text free in the US (which is what SE, PG and LibriVox start from) and the author dead over 70 years. This also applies to authors of prefaces and translators, if present in the text.
- A LibriVox recording is a separate object of protection (the narrator's performance). No problem here, because the narrator waived rights to the public domain.
- In practice: a filter on the author's year of death in the pipeline (Standard Ebooks and PG provide author metadata) plus a list of manually checked exceptions.

---

## 3. Text–audio synchronisation (forced alignment)

| Tool | Licence | Level | Status | Source |
|---|---|---|---|---|
| **whisperX** | BSD-2-Clause | words (Whisper + wav2vec2 alignment) | active. GPU <8 GB for large-v2 or CPU with int8 | [GitHub m-bain/whisperx](https://github.com/m-bain/whisperx) |
| **aeneas** | AGPL v3 | arbitrary fragments, the author notes "not designed for word-level". Output includes JSON, SMIL (EPUB3 Media Overlays), VTT, TextGrid | last release 1.7.3.0 of 2017-03-16, tested on Python 2.7 and 3.5. Requires eSpeak and FFmpeg | [PyPI aeneas](https://pypi.org/project/aeneas/) |
| **torchaudio `forced_align` + MMS_FA** | (model licence not given on the page) | tokens and words for a known transcript | **deprecated in 2.8, removed in 2.9** | [torchaudio 2.8 tutorial](https://docs.pytorch.org/audio/2.8/tutorials/ctc_forced_alignment_api_tutorial.html) |
| **Montreal Forced Aligner** | (licence not given on the models page) | phonemes and words. Model `english_us_arpa` trained on LibriSpeech | active | [MFA: Pretrained models](https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/models/index.html) |

Notes:
- whisperX transcribes first and then aligns. Aligning a *known* text (from the ebook) is not documented, although `whisperx.align` accepts segments you can supply yourself ([README](https://github.com/m-bain/whisperx)). A simpler variant is to transcribe with Whisper and match the result to the ebook text (diff), which must be done anyway because LibriVox narrators read intros and disclaimers.
- The wav2vec2 alignment models have their own licences, which the README does not state ([README](https://github.com/m-bain/whisperx)). Check before commercial use.
- AGPL in aeneas: a network service that *modifies* aeneas must share its code. Running it offline in a pipeline and serving only finished JSON files is safer (own interpretation).
- MFA gives phoneme boundaries. Useful beyond books, e.g. to compare the learner's pronunciation with a reference (related to the pronunciation-scoring tickets).

**Proposed pipeline (offline, once per book):** SE text (XHTML) → sentence split → LibriVox audio (chapter MP3s) → whisperX with word timestamps → match to the SE text → JSON `{sentence, words[{w, start, end}]}` → static hosting. The app's reader highlights the current word, and on tap plays the word or the whole sentence, translates it and adds it to reviews. This means no server cost while reading.

---

## 4. Recommendation

1. **Real-recording examples, stage 1 (MVP):** external links "Listen on YouGlish (US)" and "See it in films (PlayPhrase)" opening in a new tab are enough. Zero legal risk and zero integration. **We do not scrape** PlayPhrase or YouTube ([PlayPhrase](https://www.playphrase.me/fair-use-policy.html), [YouTube policies](https://developers.google.com/youtube/terms/developer-policies)).
2. **Stage 2:** an embedded YouGlish widget with `accent=us` in the web version. Before rolling it out, **write to YouGlish** for a partner key and agree a plan. This is mandatory for use in a mobile app and for any monetisation, even ads ([docs](https://youglish.com/api/doc/js-api), [terms](https://youglish.com/api/terms)). The app's terms must include a copyright notice and links to YouTube's terms and Google's privacy policy.
3. **Books:** we build our own small catalogue of selected titles (10–30 to start, classics plus non-fiction and essays closer to professional language). Text from **Standard Ebooks** (CC0), audio from **LibriVox** (public domain), with hand-picked American-accent narrators. Every title passes the **double public-domain filter: free in the US and the author dead over 70 years**. Gutenberg only as a backup source, with all PG references removed from texts.
4. **Synchronisation:** whisperX offline (BSD-2) gives word timestamps and static JSON. aeneas optional, sentences only. We do not rely on `torchaudio.forced_align`, removed in 2.9. MFA later, for phoneme-level analysis.
5. **Optional:** from the same word-aligned LibriVox recordings we can build our own "this word read by many narrators" index. A legal PlayPhrase substitute under our full control (offline and commercial too), but with read rather than meeting speech.
