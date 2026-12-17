# Research 03: Gotowe testy i skale jako podstawa testu poziomu i audytu

Ticket: [03-gotowe-testy-poziomu](../issues/03-gotowe-testy-poziomu.md)
Data: 2026-12-16. Źródła sprawdzane bezpośrednio (WebFetch), chyba że zaznaczono inaczej.

## TL;DR

- **Uznanych gotowych testów nie da się legalnie „wbudować”**. EF SET, British Council EnglishScore i materiały Cambridge są darmowe dla zdającego, ale nie znalazłem licencji, API ani zgody na używanie ich zadań w cudzym narzędziu. Można najwyżej linkować do nich jako do zewnętrznego testu kalibracyjnego.
- **Uznane są skale i deskryptory**, nie banki zadań: CEFR (w tym nowa skala *Phonological control*), kryteria IELTS i Cambridge, GSE. Na nich opieramy ocenę, a zadania generujemy sami.
- **Wymowę** w uznanych systemach ocenia się pod kątem **zrozumiałości (intelligibility)**, a nie akcentu natywnego. To pasuje do celu projektu.
- **Legalnie wolno wprost wykorzystać:** NGSL (CC BY-SA 4.0), Vocabulary Size Test Nationa, speechocean762 (dane do kalibracji oceny wymowy) oraz Azure Pronunciation Assessment (płatne API).

## 1. Przegląd źródeł: co to jest i co wolno

| Źródło | Co daje | Mówienie/wymowa? | Co wolno legalnie |
|---|---|---|---|
| **CEFR Companion Volume (2020)**, Rada Europy | Deskryptory A1–C2 dla wszystkich umiejętności; skala *Phonological control* na s. 133 (rozdz. 5.1) | Tak: 3 podskale | Stopka: „All rights reserved…”, a tłumaczenie lub reprodukcja wymaga pisemnej zgody Directorate of Communication ([PDF](https://rm.coe.int/16809ea0d4)). **Wniosek:** w narzędziu parafrazujemy deskryptory i podajemy źródło. Nie kopiujemy całych skal. Przy szerszej dystrybucji warto poprosić o zgodę. |
| **EF SET** | Test 0–100 zmapowany na A1–C2. Wersja 2-skill (R+L, 50 min), 4-skill (R+L+S+W, 90 min, mówienie i pisanie ocenia AI), test próbny 15 min ([FAQ](https://www.efset.org/faq/)) | Tak (4-skill) | Darmowy dla zdającego. FAQ nie wspomina o API ani o osadzaniu; jest oferta płatna dla firm i szkół ([FAQ](https://www.efset.org/faq/), [EF corporate](https://www.ef.com/wwes/corporate/language-testing/)). **Wniosek:** tylko jako zewnętrzny link („zrób EF SET, wpisz wynik”). Regulaminu reuse nie znalazłem, więc zakładam, że zadań nie wolno kopiować. |
| **British Council EnglishScore** | Darmowa aplikacja: gramatyka, słownictwo, czytanie, słuchanie; wynik A2–C1; płatny certyfikat ([BC](https://www.britishcouncil.org/english/learn-online/englishscore)) | Nie | Brak API i opcji osadzania. Tylko jako zewnętrzny test. |
| **Cambridge English (B2 First, C1 Advanced)** | Publiczne handbooki, sample papers, skale oceny mówienia ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF), [C1 speaking scales](https://www.cambridgeenglish.org/images/167865-cambridge-english-advanced-cae-speaking-assessment-scales.pdf)) | Tak | W pobranym tekście nie znalazłem noty licencyjnej. Materiały są © Cambridge, a zbiory testów to płatne książki ([przykład frontmatter](https://assets.cambridge.org/97813165/03577/frontmatter/9781316503577_frontmatter.pdf), nie analizowany). **Wniosek:** kryteria wolno parafrazować i stosować jako rubrykę. Zadań nie kopiujemy. |
| **IELTS Speaking band descriptors** | Publiczna wersja deskryptorów 0–9 ([PDF](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf), [kluczowe kryteria](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-key-assessment-criteria.pdf)) | Tak | Dokument jest publiczny, ale nie znalazłem w nim jawnej licencji. Stosujemy go jako wzorzec rubryki, z parafrazą i odnośnikiem. |
| **English Vocabulary / Grammar Profile** (Cambridge i partnerzy) | Słowa i struktury gramatyczne przypisane do poziomów A1–C2 | Nie | EGP: bezpłatnie do użytku niekomercyjnego. EVP: dostęp po rejestracji, „for a limited time for free” ([Wikipedia](https://en.wikipedia.org/wiki/English_Profile), źródło wtórne, wymaga weryfikacji na englishprofile.org). Nadaje się do kalibracji poziomu zadań. Hurtowo nie kopiujemy. |
| **Pearson GSE Learning Objectives** | Bezpłatne PDF-y z celami (R/W/L/S) dla dorosłych, w tym Professional English; mapowanie GSE↔CEFR ([Pearson](https://www.pearson.com/english/about/gse/learning-objectives.html)) | Tak (cele mówienia) | Do pobrania za darmo, ale stopka strony mówi „all rights reserved”, z wyraźnym zastrzeżeniem dotyczącym text/data mining i trenowania AI. Do lektury i inspiracji. Nie zasilamy nimi promptów hurtowo. |
| **DIALANG** (Lancaster) | Dawniej darmowy test diagnostyczny R/W/L/gramatyka/słownictwo z samooceną według CEFR ([Wikipedia](https://en.wikipedia.org/wiki/DIALANG)) | Nie | **Wyłączony w 2024 r.** z powodu niekompatybilności technicznej i braku finansowania ([Lancaster](https://wp.lancs.ac.uk/ltrg/projects/dialang-2-0/)). Nie do użycia. |
| **NGSL 1.2** | 2 809 słów rdzeniowych oraz listy pokrewne: TSL (TOEIC), BSL (Business), NAWL (Academic) ([NGSL](https://www.newgeneralservicelist.com/new-general-service-list)) | Nie | **CC BY-SA 4.0**: wolno używać i modyfikować z atrybucją, zmiany na tej samej licencji. |
| **Vocabulary Size Test** (Nation & Beglar) | Wersja 14k (140 pytań) lub 2×20k (po 100 pytań), wielokrotny wybór, wynik × 100/200 = liczba rodzin wyrazowych ([specyfikacja](https://www.wgtn.ac.nz/lals/resources/paul-nations-resources/vocabulary-tests/the-vocabulary-size-test/Vocabulary-Size-Test-information-and-specifications.pdf)) | Nie | Do badań nie potrzeba zgody, wystarczy cytowanie. Użycie w aplikacji nie jest wprost opisane, więc przy szerszej dystrybucji warto zapytać autorów. |
| **speechocean762** | 5 000 zdań czytanych przez osoby nienatywne (L1: mandaryński), oceny 5 ekspertów na poziomie zdania, słowa i fonemu ([OpenSLR](https://openslr.org/101/), [HF README](https://huggingface.co/datasets/mispeech/speechocean762/blob/main/README.md)) | Wymowa | OpenSLR podaje **CC BY 4.0**, a README na HF **Apache-2.0**. Obie licencje dopuszczają użycie komercyjne z atrybucją. |
| **Azure AI Speech – Pronunciation Assessment** | Accuracy (fonem, sylaba, słowo), Fluency, Completeness, Prosody (tylko en-US), PronScore; tryb scripted i unscripted; fonemy w IPA lub SAPI ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)) | Wymowa | Płatne API, na licencji usługi. Moduł „content assessment” (słownictwo, gramatyka, temat) został wycofany od SDK 1.46; Microsoft zaleca do tego LLM ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)). |

## 2. Jak uznane systemy oceniają mówienie i wymowę

### CEFR: *Phonological control* (Companion Volume 2020)
Skala ma trzy podskale: **Overall phonological control**, **Sound articulation** i **Prosodic features** ([CoE](https://coe.int/web/common-european-framework-reference-languages/phonological-competence)). Główna zasada to **zrozumiałość, nie natywność**. Autorka skali pisze, że skale typu „bez akcentu → z akcentem i trudny do zrozumienia” mają niewielki sens. Skalę walidowano jakościowo na 250 osobach i ilościowo na 272 ([Piccardo, CoE](https://rm.coe.int/the-new-scale-for-phonological-control-piccardo-/1680788b29)).

Parafraza poziomów docelowych (źródło jak wyżej):
- **B2.** Ogólnie: intonacja i akcent zwykle poprawne, głoski wyraźne, akcent obcy ma niewielki lub żaden wpływ na zrozumiałość. Artykulacja: większość głosek wyraźna, kilka systematycznych błędów nie psuje zrozumiałości. Prozodia: akcent, intonacja i rytm wspierają komunikat, widać wpływ L1.
- **C1.** Ogólnie: pełen zakres cech fonologicznych, zrozumiałość przez cały czas, a zauważalny akcent nie przeszkadza. Artykulacja: prawie wszystkie głoski kontrolowane, zwykle sam poprawia wyraźne błędy. Prozodia: płynna mowa, rzadkie potknięcia akcentu, rytmu lub intonacji, które nie wpływają na zrozumiałość.

To gotowy szkielet rubryki wymowy dla B2 i C1. Pełen tekst jest na s. 133 [Companion Volume](https://rm.coe.int/16809ea0d4).

### IELTS Speaking (skala 0–9)
Cztery równoważne kryteria: Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, **Pronunciation**. W wymowie band 6 oznacza zróżnicowaną kontrolę, słabszy rytm przy szybkiej mowie i ogólnie łatwe zrozumienie. Band 8 oznacza szeroki zakres cech, elastyczną intonację i akcent zdaniowy oraz minimalny wpływ akcentu obcego na zrozumiałość. Band 7 nie ma własnego opisu: to wszystkie cechy 6 i część cech 8 ([IELTS PDF](https://ielts.org/cdn/ielts-downloadable-assets/ielts-guidance-and-support/ielts-guides/ielts-speaking-band-descriptors.pdf)).

### Cambridge C1 Advanced (skala 0–5)
Kryteria analityczne: Grammatical Resource, Lexical Resource, Discourse Management, **Pronunciation**, Interactive Communication. Do tego ocena globalna (Global Achievement). Wymowa na 3: zrozumiały, właściwa intonacja, akcent wyrazowy i zdaniowy, wyraźne głoski. Na 5: dodatkowo efektywne użycie akcentu i intonacji do przekazania i wzmocnienia znaczenia ([Cambridge scales](https://www.cambridgeenglish.org/images/167865-cambridge-english-advanced-cae-speaking-assessment-scales.pdf)). Egzamin B2 First trwa 14 minut i jest zdawany w parach lub trójkach ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF)). Interactive Communication dobrze pasuje do kontekstu spotkań IT.

### Ocena automatyczna (maszynowa)
- **Azure Pronunciation Assessment** zwraca ocenę na poziomie fonemu i słowa, typ błędu (np. mispronunciation, omission) oraz prozodię dla en-US, czyli zgodnie z wybranym wzorcem General American ([MS Learn](https://learn.microsoft.com/en-ca/azure/ai-services/speech-service/how-to-pronunciation-assessment)). Wyniki są wewnętrzną skalą 0–100 Microsoftu, a nie poziomem CEFR. Mapowanie na B2/C1 trzeba skalibrować samemu.
- **speechocean762** pokazuje typowy schemat ocen ludzkich: zdanie (accuracy, fluency, prosodic 0–10, completeness), słowo (accuracy, stress), fonem (0–2) ([HF](https://huggingface.co/datasets/mispeech/speechocean762/blob/main/README.md)). Może posłużyć jako format danych i zestaw testowy dla własnej oceny, z jednym zastrzeżeniem: L1 mówców to mandaryński, nie polski.

## 3. Opcje dla każdej umiejętności

| Umiejętność | Opcja A: zewnętrzny uznany test (link) | Opcja B: własne zadania oparte na uznanych skalach | Uwagi |
|---|---|---|---|
| Czytanie | EF SET (2-skill), EnglishScore | Teksty IT generowane przez LLM, poziom weryfikowany deskryptorami CEFR (Reading) i EVP | Kalibracja: porównać z wynikiem EF SET na kilku uczniach |
| Słuchanie | EF SET, EnglishScore | Nagrania TTS i fragmenty spotkań, pytania LLM | Te same uwagi co przy czytaniu |
| Gramatyka | EnglishScore | Pula zadań budowana według EGP (struktury B2/C1); EGP tylko niekomercyjnie | Adaptacyjnie: szybko odrzucić A2/B1 |
| Słownictwo | — | **VST Nationa** (gotowy, darmowy do badań) oraz zadania na **NGSL/BSL/NAWL (CC BY-SA)** i słownictwo IT z GLOSSARY.md | Najmocniejsza „gotowa” opcja w całym zestawie |
| Pisanie | EF SET 4-skill (AI) | Zadanie e-mail lub podsumowanie spotkania, ocena LLM według rubryki CEFR (Written production) i kryteriów pisania Cambridge (Content, Communicative Achievement, Organisation, Language, 0–5) ([B2 handbook](https://cambridgeenglish.org/pl/Images/b2-first-handbook.PDF)) | |
| Mówienie | EF SET 4-skill (AI) | Zadanie typu stand-up lub opis incydentu. Transkrypcja plus ocena LLM według rubryki łączącej IELTS (4 kryteria) i Cambridge (Discourse Mgmt, Interactive Comm.) | Wynik podawać jako przybliżony poziom CEFR |
| Wymowa | — (żaden darmowy test publiczny nie daje osobnego wyniku wymowy) | Czytanie na głos (scripted) i swobodna wypowiedź (unscripted) w Azure PA. Wynik mapowany na 3 podskale CEFR *Phonological control*. Dodatkowo lista typowych błędów Polaków (np. /θ/, /ð/, /w/–/v/, redukcja samogłosek) | Progi kalibrować na kilku próbkach ocenionych przez człowieka |

## 4. Ryzyka i luki

- **Licencje:** nie znalazłem regulaminu EF SET dotyczącego reuse. Licencję EVP opisuje tylko źródło wtórne. Nota © w PDF-ach Cambridge i IELTS nie wyszła w pobranym tekście. Dopóki narzędzie jest prywatne i niekomercyjne, ryzyko jest niskie, pod warunkiem że parafrazujemy i nie kopiujemy zadań. Przy publikacji dla wielu uczniów trzeba to zweryfikować.
- **Trafność:** własny test oparty na deskryptorach to **szacunek** poziomu, a nie certyfikat. Trzeba to komunikować uczniom.
- **Ocena wymowy:** Azure ocenia zgodność z wzorcem en-US, a nie zrozumiałość. CEFR stawia na zrozumiałość. Trzeba wyraźnie oddzielić błędy, które psują zrozumiałość (priorytet), od cech akcentu, które jej nie psują.
- **DIALANG** odpada, bo od 2024 r. jest niedostępny.

## 5. Rekomendacja

1. **Rama oceny = CEFR Companion Volume.** Każdy wynik audytu podajemy jako poziom CEFR. Rubryki budujemy z parafrazowanych deskryptorów, a dla wymowy z 3 podskal *Phonological control* (zasada: zrozumiałość ponad natywność).
2. **Rubryka mówienia = hybryda IELTS i Cambridge**: Fluency/Discourse, Lexis, Grammar, Pronunciation, Interactive Communication. Ocenia LLM na podstawie transkrypcji, a wymowę Azure PA.
3. **Test poziomu = własne krótkie zadania adaptacyjne** (czytanie, słuchanie, gramatyka, słownictwo, pisanie, mówienie, wymowa). Słownictwo opieramy na **VST + NGSL/BSL/NAWL**, bo to jedyne w pełni otwarte „gotowe” materiały.
4. **Kalibracja zewnętrzna = EF SET** (darmowy, CEFR, 4 umiejętności) jako opcjonalny link. Uczeń wpisuje swój wynik, a my porównujemy go z naszym szacunkiem. Nie osadzamy i nie kopiujemy zadań EF, Cambridge ani British Council.
5. **Wymowa = Azure Pronunciation Assessment (en-US)** z mapowaniem na CEFR, kalibrowanym na kilkunastu próbkach ocenionych przez człowieka. speechocean762 (CC BY 4.0 / Apache-2.0) służy jako wzorzec formatu danych i zestaw testowy.
6. Przed udostępnieniem narzędzia szerzej trzeba uzyskać zgodę Rady Europy na cytowanie deskryptorów i sprawdzić warunki EVP, EGP i VST.
