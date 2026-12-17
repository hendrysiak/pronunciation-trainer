# Ocena wymowy na poziomie głosek: porównanie narzędzi

Ticket: [01-ocena-wymowy-narzedzia](../issues/01-ocena-wymowy-narzedzia.md) · Stan na 2026-12-16 · Kursy walut przybliżone (1 USD ≈ 3,6–3,7 zł, nie weryfikowane).

## Tabela porównawcza

| Opcja | Co mierzy | Jakość (co wiadomo) | Koszt / darmowy limit | Przeglądarka / telefon | Prywatność nagrań |
|---|---|---|---|---|---|
| **Azure AI Speech – Pronunciation Assessment** | Accuracy na poziomie głoski, sylaby (tylko en-US), słowa i całości; Fluency; Completeness (tylko z tekstem wzorcowym); **ProsodyScore** (akcent, intonacja, tempo, rytm, tylko en-US); błędy słowne: Omission, Insertion, Mispronunciation, UnexpectedBreak, MissingBreak, Monotone; alfabet IPA; **NBest fonemów** (co faktycznie powiedziano zamiast wzorca) [1] | Dojrzały produkt komercyjny; brak osobnego pola „akcent wyrazowy” (stres tylko w ProsodyScore); intonacja zgłaszana tylko jako „Monotone” [1]. Tryb bez tekstu (swobodna wypowiedź) ma słabszy model STT, Microsoft zaleca najpierw STT, potem ocenę względem transkrypcji [1] | Rozliczane jak Speech to Text Standard [2]. **F0: 5 h audio/mies. za darmo** [2]. Oficjalna strona cen nie pokazuje kwot (placeholdery „$-”) [2]; wg wątku Microsoft Q&A z 11.2025 ok. **1–1,32 USD/h** (odpowiedź wolontariusza, niepotwierdzona) [3] | SDK JS z przykładem „BrowserJS”, REST/WebSocket [1]; działa w przeglądarce telefonu (klucz trzeba chować za backendem/tokenem) | Real-time i pronunciation assessment: „Microsoft does not retain or store the data” [4]; logowanie domyślnie wyłączone [5] |
| **SpeechSuper** | Głoska, sylaba, słowo, zdanie; wstawienia/opuszczenia/podstawienia głosek; **akcent wyrazowy (syllable stress)**, łączenia (liaison), loss of plosion, ton rosnący/opadający na końcu zdania; płynność, rytm; tryb swobodny (wymowa, płynność, gramatyka, słownictwo) [6]; en-US dostępny [7] | Brak niezależnych danych w źródłach pierwotnych; najbogatszy zestaw cech prozodycznych na papierze [6] | Za żądanie: zdanie 0,006 USD, akapit 0,008 USD, swobodna 0,03–0,035 USD; **minimum 20 USD/mies.** (≈ 75 zł) w Pay As You Go [8]. Free trial jest, bez podanego limitu [7][8] | SDK: iOS, Android, Web, desktop; HTTP i WebSocket [6] | Audio „promptly and permanently discarded” po ocenie; firma z Suzhou (Chiny), miejsce przetwarzania niepodane [9] |
| **Speechace** | Basic: wynik wymowy słowa/zdania, feedback na głoskach i sylabach, **lexical stress**; Pro: + płynność, intonacja, pauzy/pitch/tempo, skale IELTS/CEFR/PTE; Premium: + swobodna wypowiedź [10] | Brak niezależnych danych w źródłach; produkt nastawiony na testy (IELTS/CEFR) [10] | **Basic 40 USD/mies.** (5000 żądań po 15 s), Pro 80 USD, Premium 125 USD; nadwyżki 0,008–0,0125 USD/15 s; free trial bez podanego limitu [10][11] | CORS domyślnie wyłączony, wywołania tylko z backendu [11] | Strona FAQ nic nie mówi o retencji audio [11] |
| **wav2vec2 phoneme (lokalnie)** np. `facebook/wav2vec2-lv-60-espeak-cv-ft` | Rozpoznaje **ciąg fonemów (IPA)**, a nie słowa; porównanie z wymową wzorcową (słownik) daje błędy głosek [12] | Bez akcentu i intonacji. Dokładność zależy od tego, jak zbudujesz porównanie (GOP, patrz niżej) | Darmowy (Apache-2.0) [12]; koszt to serwer/CPU | Duży model (wymaga serwera). Wersja do przeglądarki: `speako-phoneme-recognizer` (XLS-R 300M, ONNX q8, ~355 MB, Transformers.js, 39 fonemów TIMIT) [13]; ciężkie dla telefonu | Pełna: audio nie opuszcza urządzenia/serwera |
| **GOP (Goodness of Pronunciation) na wav2vec2 + forced alignment** | Wynik dla każdej głoski względem tekstu wzorcowego [14] | Badanie Radboud 2025: korelacja z ocenami ekspertów na speechocean762 tylko **PCC ok. 0,44–0,46** na poziomie głoski, MCC 0,17–0,37 [14]; czyli nadaje się do wskazania podejrzanych głosek, nie do precyzyjnego oceniania | Darmowe; praca developerska | Serwer (Python) | Pełna |
| **OpenPronounce** (gotowy open source) | Wynik ogólny, accuracy, fluency, „prosodic”; błędnie wymówione słowa + usłyszane głoski; z tekstem i bez [15] | Pearson **0,85** z ekspertami (dorośli, czytanie znanego zdania, speechocean762), 0,42 dla swobodnej mowy dzieci [15]; projekt młody (279 gwiazdek) [15] | Darmowy, ale **AGPL-3.0** (od 0.5; do 0.4 MIT), licencja komercyjna osobno [15] | Serwer/Docker, HTTP API, CPU; modele ~1,2 GB [15] | Pełna (self-hosted) [15] |
| **Montreal Forced Aligner** | Wyrównanie czasowe tekst–głoski (Kaldi); klocek do GOP, nie gotowa ocena [16] | Standard w fonetyce; sam nie ocenia | Darmowy (conda) [16] | Tylko serwer/desktop | Pełna |
| **Whisper (ASR)** | Transkrypcja słów | **Ukrywa błędy**: ASR „często poprawia” błędy wymowy, mocniejszy Whisper wykrywa ich gorzej [17]; dekoder normalizuje do prawdopodobnych słów („height” → „hate”) [18]. Przydatny do transkrypcji swobodnej wypowiedzi, nie do oceny głosek | Darmowy lokalnie | Wersje web istnieją (whisper-web, Transformers.js) [19] | Pełna lokalnie |
| **Claude (aplikacja, tryb głosowy)** | Mowa jest zamieniana na tekst, nagranie kasowane, zostaje transkrypcja [20] | Claude dostaje tekst, więc **nie słyszy wymowy**; może co najwyżej zauważyć słowa źle rozpoznane | W ramach planu (też Free/Pro) [20] | iOS, Android, desktop, web [20] | Nagranie kasowane domyślnie [20] |
| **Claude API** | Wejście: tekst i obraz, **bez audio** [21]; `input_audio` zwraca błąd 400 [22] | Nie oceni wymowy bezpośrednio; świetny do interpretacji wyników z Azure/GOP (JSON) i do dawania wskazówek po polsku | Tokeny (np. Haiku 5.5 od 0,10 USD/MTok wejścia) [21] | – | – |
| *Dla kontekstu: modele audio-językowe (GPT-4o-Audio)* | Wykrywanie błędów na poziomie słowa | F1 46,3 bez dostrajania; kaskady ASR+LLM ≤ 26,8 [17]; za słabe jako jedyne źródło oceny | (nie badano cen) | – | – |

## Rekomendacja

1. **Główny silnik: Azure Pronunciation Assessment (en-US, IPA, prosodia, NBest fonemów).** Jako jedyna opcja w budżecie daje jednocześnie głoski, sylaby, prozodię i informację, jaką głoskę uczeń powiedział zamiast wzorcowej (kluczowe dla typowych polskich błędów: /θ/→/f,t/, /æ/→/e/, /ɪ/ vs /iː/). Nie przechowuje audio [4], co pasuje do reguły „kasujemy nagrania po ocenie”. Darmowe 5 h/mies. [2] wystarczy na kilku uczniów przy ćwiczeniach krótkich (ok. 5 min samego nagrania dziennie to ok. 2,5 h/mies. na osobę); powyżej tego ok. 1–1,3 USD/h [3] mieści się w 50 zł. **Do sprawdzenia przy wdrożeniu:** aktualna stawka w kalkulatorze Azure (strona cen nie pokazała kwot) i czy F0 limituje równoległe połączenia.
2. **Interpretacja i coaching: Claude** (projekt/skille albo API z Haiku/Sonnet) czyta JSON z Azure i tłumaczy po polsku, co poprawić; Claude sam nie słyszy audio [20][22].
3. **Plan B / tryb offline: OpenPronounce lub własny GOP na wav2vec2** na serwerze Łukasza. Darmowe i w pełni prywatne, ale słabsza i mniej szczegółowa ocena, brak porządnej prozodii; uwaga na AGPL [15].
4. **Odrzucone na start:** Speechace (min. 40 USD/mies. ≈ 150 zł) [10] i SpeechSuper (min. 20 USD/mies. ≈ 75 zł, dane w Chinach) [8][9]. Oba przekraczają budżet. SpeechSuper ma najlepszy opis akcentu wyrazowego, więc warto go wziąć pod uwagę, gdyby budżet wzrósł. Whisper tylko do transkrypcji swobodnych wypowiedzi, nigdy jako sędzia wymowy [17][18].
5. Akcent wyrazowy (stress) jest słabym punktem Azure (brak osobnego pola). Warto przewidzieć ćwiczenia stresu oparte na sylabach i ProsodyScore, a precyzję zweryfikować na kilku nagraniach testowych.

## Źródła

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
14. https://arxiv.org/pdf/2506.12067 (Parikh i in., Radboud, 2025)
15. https://github.com/Halleck45/OpenPronounce
16. https://montreal-forced-aligner.readthedocs.io/en/latest/
17. https://arxiv.org/html/2601.14744v1 (Liu i in., NUS, 2026)
18. https://aclanthology.org/2026.nlp4call-1.8.pdf (Sohail, Ballier, 2026)
19. https://github.com/xenova/whisper-web
20. https://support.claude.com/en/articles/11101966-use-voice-mode
21. https://platform.claude.com/docs/en/about-claude/models/overview.md
22. https://platform.claude.com/docs/en/api/openai-sdk
