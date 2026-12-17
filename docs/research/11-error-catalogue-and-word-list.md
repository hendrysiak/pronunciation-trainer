# Treść katalogu błędów i startowa lista słów

Ticket: [11-tresc-katalogu-i-listy-slow](../issues/11-tresc-katalogu-i-listy-slow.md) · Stan na 2026-12-17 · Akcent wzorcowy: General American (GA) · Kształt katalogu: [06-katalog-bledow-i-program](../issues/06-katalog-bledow-i-program.md) · Fakty o silniku: [01-ocena-wymowy-narzedzia](01-pronunciation-scoring-tools.md)

**Konwencja zapisu.** Transkrypcje podaję w symbolach IPA, których Azure używa dla en-US (np. /i/ zamiast /iː/, /u/, /ɑ/, /ɔ/, /ɝ/, /ɚ/; bez znaku długości i bez flapu /ɾ/, bo nie ma go w zestawie en-US) [3]. Dzięki temu zapis w katalogu da się wprost porównać z polem `Phoneme` w wyniku Azure. Wymowę GA z flapem (np. *data* [ˈdeɪɾə]) zaznaczam w uwagach.

**Oznaczenie źródeł.** (W) = źródło wtórne (opis cudzych badań). Gdzie pierwotnego tekstu nie udało się przeczytać (Brown 1988/1991, Catford 1987, Munro i Derwing 2006, książki Sobkowiaka i Szpyry-Kozłowskiej 2015), podaję to wprost.

## TL;DR

- **Najwyżej w kolejce (duży wpływ na zrozumiałość i częsty u Polaków):** aspiracja /p t k/, ubezdźwięcznianie na końcu wyrazu razem z długością samogłoski przed spółgłoską dźwięczną, /ɪ/–/i/, /æ/–/ɛ/, samogłoska /ɝ/ (NURSE: *work*, *nurse*), akcent zdaniowy (nuclear stress), oraz **słowa wymawiane „z pisowni”** (*said*, *foreign*, *height*). Te pozycje są w Lingua Franca Core (LFC) albo mają wysokie obciążenie funkcjonalne, a literatura polska opisuje je jako typowe [5][6][7][8][13][14][23][24].
- **Środek:** akcent wyrazowy (zwłaszcza przesuwanie w lewo w słowach typu *develop*, *computer*), /oʊ/–/ɔ/–/ɑ/, /ʌ/ (w tym błędy z pisowni: *country*), schwa w sylabach nieakcentowanych, /ŋ/ (+[k/g]), /w/–/v/, łączenie zamiast zwarcia krtaniowego.
- **Nisko (ćwiczyć, ale nie na start):** /θ ð/, /ʊ/–/u/, ciemne /l/, jakość /r/, polskie „twarde” /ʃ tʃ/, rytm akcentowy i słabe formy, ruch tonu. LFC uznaje je za niekonieczne dla zrozumiałości, a /θ/–/f/ i /ʊ/–/u/ mają niskie obciążenie funkcjonalne [6][7][9][10].
- **Azure mierzy twardo głoski** (wynik głoski + NBest: co powiedziano zamiast wzorca) i słowa [1]. **Pomiar orientacyjny**: akcent wyrazowy (brak pola stresu w wyniku sylab), intonacja (tylko flaga `Monotone`), rytm, słabe formy, łączenie (pośrednio przez `UnexpectedBreak`/Fluency/ProsodyScore) oraz aspiracja i ciemne /l/ (brak osobnych symboli w zestawie en-US) [1][3].
- **Lista słów:** 52 słowa (24 IT, 28 codzienne). Część codziennych pochodzi z badań Szpyry-Kozłowskiej, która za priorytet uważa właśnie często źle wymawiane słowa, a nie pojedyncze głoski [23][24][25]. Słowa IT dobrałem sam (brak badań pierwotnych), według tych samych mechanizmów błędu.

## 1. Podstawy priorytetyzacji

**Priorytet = wpływ na zrozumiałość × typowa częstość u Polaków** (decyzja z ticketu 06). W profilu ucznia częstość zastępuje się jego własną częstością z diagnozy.

**Lingua Franca Core (Jenkins 2000, 2002).** LFC to zestaw cech, bez których w rozmowach nie-rodzimych użytkowników angielskiego dochodziło do niezrozumienia [5].
- *Rdzeń (ważne):* wszystkie spółgłoski poza /θ ð/; aspiracja początkowego /p t k/; zbitki spółgłosek na początku wyrazu (opuszczanie w środku i na końcu jest dopuszczalne); długość samogłosek, w tym skracanie przed spółgłoską bezdźwięczną (*kit* krótsze niż *kid*); jakość samogłoski NURSE /ɝ/; akcent zdaniowy, w tym kontrastywny [6][7].
- *Poza rdzeniem:* /θ ð/, ciemne /l/, jakość samogłosek (poza NURSE, o ile spójna), słabe formy, część zjawisk mowy łączonej (np. asymilacja), akcent wyrazowy, rytm akcentowy, ruch tonu [6][7].
- *Uwagi:* LFC wymaga też rotycznego /r/ i niewymawiania flapu /t/ [7] (W). W GA flap jest normą, więc flap uznajemy za poprawny, ale [t] też nie jest błędem. LFC opisuje komunikację między nie-rodzimymi mówcami; Szpyra-Kozłowska uważa go za wstępny i wymagający dalszych badań [25] (W). Część pozycji LFC kwestionowano (np. /θ ð/, akcent wyrazowy) [7] (W). Dlatego LFC traktuję jako jeden z dwóch filarów, nie jako jedyne kryterium.

**Obciążenie funkcjonalne (functional load, FL).** FL mierzy, ile par wyrazów rozróżnia dany kontrast. Catford (1987) liczył pary minimalne; Brown (1988/1991) dodał ważenie częstością słów i części mowy. Obie listy są w dużej mierze zgodne [8] (W).
- *Wysokie FL* (wg źródeł wtórnych): /p/–/b/ (najwyżej u Browna), /l/–/r/, /i/–/ɪ/, /æ/–/ɛ/, /ɔ/–/oʊ/ [8][9][10] (W); w rankingu Gilnera i Moralesa dla 10 000 najczęstszych słów także /t/–/d/, /k/–/g/, /s/–/z/, /ɪ/–/ɛ/, /ɛ/–/ʌ/ [12].
- *Niskie FL:* /f/–/θ/ (najniżej u Browna), /θ/–/t/, /ʊ/–/u/, /tʃ/–/dʒ/ [9][10] (W); w badaniu Suzukidy i Saito także /ð/–/z/, /θ/–/s/ [11].
- *Dowody na wpływ:* Munro i Derwing (2006) pokazali, że błędy w kontrastach o wysokim FL bardziej obniżają zrozumiałość niż błędy o niskim FL [8] (W; oryginału nie czytałem). Suzukida i Saito: tylko błędy w spółgłoskach o wysokim FL konsekwentnie obniżały ocenę zrozumiałości u rodzimych słuchaczy [11].
- *Nie zweryfikowano:* dokładnych numerów rang Browna dla par spoza listy powyżej (np. /w/–/v/, /n/–/ŋ/, /ʌ/–/ɑ/). Oryginał Browna i tabela w pracy Gilnera były niedostępne.

**Błędy leksykalne.** Szpyra-Kozłowska i Stasiak twierdzą, że słowa zapamiętane w złej, „pisownianej” formie (*foreign* jako [foˈrejn]) przeszkadzają w komunikacji bardziej niż ogólne błędy głoskowe i prozodyczne [24]. To twierdzenie opiera się na ich wcześniejszych badaniach, nie na danych z tego artykułu [24]. W badaniu zaawansowanych studentów tylko 41% z 1600 wymówień testowych słów było poprawnych [23]. Stąd osobna lista słów (sekcja 7).

## 2. Co Azure mierzy twardo, a co orientacyjnie

| Obszar | Co daje Azure | Ocena |
|---|---|---|
| Głoski | `AccuracyScore` dla każdej głoski (en-US, IPA) i `NBestPhonemes`, czyli głoski-kandydaci z wynikiem (np. wzorzec /ɛ/, usłyszane /ə/) [1] | **twardo** dla kontrastów, które zestaw en-US zapisuje różnymi symbolami: /ɪ/ vs /i/, /æ/ vs /ɛ/, /ʌ/ vs /ɑ/, /ɝ/, /θ/ vs /f/ /t/ /s/, /ŋ/, /w/ vs /v/, /d/ vs /t/ [3] |
| Cechy bez symbolu | Zestaw en-US nie ma aspiracji (ʰ), ciemnego /l/ ani flapu [3] | **orientacyjnie** (co najwyżej pośrednio przez wynik głoski) |
| Długość | `Duration` każdej głoski (jednostki 100 ns) [1] | **orientacyjnie** (stosunek długości samogłosek trzeba liczyć samemu; brak normy od Microsoftu) |
| Słowa | `AccuracyScore` słowa; `Mispronunciation` przy wyniku < 60; `Omission`/`Insertion` tylko z tekstem wzorcowym [1] | **twardo**, z zastrzeżeniem: podobnie brzmiące inne słowo (*they* zamiast *there*) może dostać wysoki wynik; Microsoft zaleca porównać rozpoznany tekst z wzorcowym i traktować wyniki głosek jako heurystykę [4] |
| Sylaby | `AccuracyScore` sylaby (tylko en-US) [1] | brak znacznika akcentu w wyniku [1], więc akcent wyrazowy: **orientacyjnie** |
| Prozodia | `ProsodyScore` (akcent, intonacja, tempo, rytm; całość wypowiedzi, tylko en-US) [1][2] | **orientacyjnie** |
| Pauzy | `UnexpectedBreak` / `MissingBreak` z poziomem pewności (zalecany próg 0,75) [1] | **orientacyjnie** |
| Intonacja | tylko `Monotone`, wykrywane dla całej wypowiedzi i doklejane do każdego słowa; brak tonu per słowo [1] | **orientacyjnie** |

Ogólne zastrzeżenie: wynik to „odległość” od rodzimych mówców z danych treningowych (ponad 100 000 h), nie miara zrozumiałości [2]. Na wynik wpływa jakość głosu i szum [2].

## 3. Głoski

Kolejność według priorytetu. Pary minimalne w IPA zgodnym z Azure.

### G1. Brak aspiracji /p t k/ — **priorytet: wysoki**
- **Błąd:** polskie /p t k/ są nieprzydechowe; rodzimy słuchacz może usłyszeć /b d g/ (*town* jak *down*); trudno przenieść aspirację do swobodnej mowy [13].
- **Uzasadnienie:** LFC rdzeń [6][7]; /p/–/b/, /t/–/d/, /k/–/g/ to kontrasty o wysokim FL [9][10][12].
- **Przykłady:** pin /pɪn/ – bin /bɪn/; town /taʊn/ – down /daʊn/; coat /koʊt/ – goat /goʊt/; pair /pɛr/ – bear /bɛr/; *ale bez przydechu po /s/:* spin, stack, skill.
- **Azure:** **pomiar orientacyjny**. Aspiracja nie ma osobnego symbolu [3]; brak przydechu może obniżyć wynik /p t k/ albo dać /b d g/ w NBest, ale to niepewne. Do sprawdzenia na nagraniach testowych.

### G2. Ubezdźwięcznianie na końcu wyrazu + długość samogłoski — **priorytet: wysoki**
- **Błąd:** polskie ubezdźwięcznianie końcowe (*bad* jak *bat*), często z krótszą samogłoską; zacierają się pary *pat/pad* [14] (W). W angielskim główną wskazówką dźwięczności końcowej jest dłuższa samogłoska; w polskim ta różnica jest minimalna [16]. Schwartz łączy ubezdźwięcznianie u Polaków ze zwarciem krtaniowym przed następnym słowem na samogłoskę [15].
- **Uzasadnienie:** LFC rdzeń (spółgłoski i skracanie przed bezdźwięczną) [6][7]; /t/–/d/, /s/–/z/ o wysokim FL [10][12].
- **Przykłady:** bad /bæd/ – bat /bæt/; leave /liv/ – leaf /lif/; eyes /aɪz/ – ice /aɪs/; dog /dɔg/ – dock /dɑk/; *IT:* code /koʊd/ – coat /koʊt/.
- **Azure:** głoska końcowa **twardo** (/d/ vs /t/ w NBest); długość samogłoski **orientacyjnie** (z pola `Duration`) [1].

### G3. /ɪ/–/i/ — **priorytet: wysoki**
- **Błąd:** jedno polskie [i] dla obu (*ship/sheep*), brak kontrastu długości [14] (W); u zaawansowanych bardzo trudne słowa z ciągiem samogłosek przednich wysokich (*cheating*, *receiving*: 7,5% poprawnych) [23].
- **Uzasadnienie:** LFC rdzeń (długość) [6][7]; wysokie FL u Catforda i Browna [8] (W).
- **Przykłady:** ship /ʃɪp/ – sheep /ʃip/; live /lɪv/ – leave /liv/; fill /fɪl/ – feel /fil/; bit /bɪt/ – beat /bit/; *IT:* fit /fɪt/ – feat /fit/.
- **Azure:** **twardo** (osobne symbole /ɪ/ i /i/) [3].

### G4. /æ/–/ɛ/ (i /æ/→[a]) — **priorytet: wysoki**
- **Błąd:** /æ/ zastępowane polskim [ɛ] albo [a], częściej [a] [13]; *man/men* [14] (W).
- **Uzasadnienie:** /æ/–/ɛ/ to kontrast o wysokim FL [9][12] (W). LFC nie wymaga jakości samogłoski, ale tu kontrast opiera się głównie na jakości, więc FL przeważa.
- **Przykłady:** bad /bæd/ – bed /bɛd/; man /mæn/ – men /mɛn/; sad /sæd/ – said /sɛd/; pan /pæn/ – pen /pɛn/; *IT:* cache /kæʃ/, stack /stæk/, back-end /ˈbækˌɛnd/.
- **Azure:** **twardo** (/æ/, /ɛ/ osobno; [a] pojawi się jako /ɑ/ lub /ʌ/ w NBest) [1][3].

### G5. NURSE /ɝ/ i /ɚ/ — **priorytet: wysoki**
- **Błąd:** /ɝ/ jako polskie [o] lub [ɛ] [14] (W), często z wymową z pisowni: *work* jak [work], *nurse* jak [nars], *Turner* [ˈtarner] [24].
- **Uzasadnienie:** jedyna samogłoska, której jakość LFC uznaje za konieczną [7] (W). Mylenie *work*/*walk* bezpośrednio grozi niezrozumieniem.
- **Przykłady:** work /wɝk/ – walk /wɔk/; word /wɝd/ – ward /wɔrd/; firm /fɝm/ – farm /fɑrm/; burn /bɝn/ – barn /bɑrn/; *IT:* server /ˈsɝvɚ/, framework /ˈfreɪmwɝk/.
- **Azure:** **twardo** (/ɝ/ i /ɚ/ to osobne symbole) [3].

### G6. /oʊ/, /ɔ/, /ɑ/ zlane w polskie [o] — **priorytet: średni–wysoki**
- **Błąd:** monoftongizacja dyftongów (*don't* jak [dont], *near*) i dyftong tam, gdzie go nie ma (*saw* jak [sow]) [24]; /ɔ/ jako [o] lub [ow] [14] (W). Dodatkowo GA /ɑ/ w pisowni „o” (*hot*, *lock*) czytane jako [o].
- **Uzasadnienie:** /ɔ/–/oʊ/ ma wysokie FL u Catforda i Browna [8] (W); /ɔ/–/oʊ/ w rankingu Gilnera [12]. W części GA /ɑ/ i /ɔ/ się zlewają (cot–caught), więc ważniejszy jest kontrast z /oʊ/.
- **Przykłady:** coat /koʊt/ – caught /kɔt/; low /loʊ/ – law /lɔ/; won't /woʊnt/ – want /wɑnt/; boat /boʊt/ – bought /bɔt/; hole /hoʊl/ – hall /hɔl/.
- **Azure:** **twardo** [3].

### G7. /ʌ/ (i błędy pisowni wokół niego) — **priorytet: średni**
- **Błąd:** /ʌ/ odbierane jako polskie [a] [13]; wg innych opisów też [u] lub [o] [14] (W). Największy problem to pisownia: *country* [ˈkawntri], *come*, *month* [24].
- **Uzasadnienie:** /ɛ/–/ʌ/ w rankingu Gilnera [12]; polskie [a] jest dość bliskie GA /ʌ/, więc sama jakość waży mniej niż wymowa z pisowni.
- **Przykłady:** cup /kʌp/ – cop /kɑp/; luck /lʌk/ – lock /lɑk/; bug /bʌg/ – bag /bæg/; color /ˈkʌlɚ/; *IT:* debug /diˈbʌg/.
- **Azure:** **twardo** [3].

### G8. /ŋ/ z dodanym [k]/[g] — **priorytet: średni**
- **Błąd:** /ŋ/ z dodatkowym [k] lub [g] (*singing*, *strong*) [14] (W).
- **Uzasadnienie:** LFC rdzeń (spółgłoski) [6]; FL /n/–/ŋ/ niezweryfikowane. Dodane [g] rzadko myli słowa, ale jest bardzo słyszalne i częste.
- **Przykłady:** sin /sɪn/ – sing /sɪŋ/; thin /θɪn/ – thing /θɪŋ/; ban /bæn/ – bang /bæŋ/; singer /ˈsɪŋɚ/ (bez [g]); *IT:* string /strɪŋ/, logging /ˈlɔgɪŋ/.
- **Azure:** **twardo** (dodane /g/ powinno wyjść jako `Insertion`/obniżony wynik; /ŋ/ ma własny symbol) [1][3].

### G9. /w/–/v/ — **priorytet: średni (głównie słownictwo IT)**
- **Błąd:** polska litera „w” = [v]; w słowach znanych z pisowni (*Windows*, *web*, *wiki*) Polacy mówią [v]. Odwrotnie, rzadziej, [w] za /v/ (hiperkorekta). Opis mechanizmu: obserwacja autorska, bez źródła pierwotnego. Tergujeff wymienia /w/–/v/ wśród kontrastów o wysokim FL [10] (W).
- **Przykłady:** wet /wɛt/ – vet /vɛt/; west /wɛst/ – vest /vɛst/; wine /waɪn/ – vine /vaɪn/; *IT:* Windows /ˈwɪndoʊz/, web /wɛb/.
- **Azure:** **twardo** [3].

### G10. Schwa i redukcja w sylabach nieakcentowanych — **priorytet: średni**
- **Błąd:** pełne samogłoski w miejscu /ə/ (polski nie ma redukcji jakościowej) [13][14].
- **Uzasadnienie:** Ghosh i Levis: utrata zrozumiałości przy złym akcencie wyrazowym wynika głównie ze zmiany jakości samogłoski [19]. LFC nie wymaga słabych form [6].
- **Przykłady:** about /əˈbaʊt/; computer /kəmˈpjutɚ/; problem /ˈprɑbləm/; parameter /pəˈræmətɚ/; method /ˈmɛθəd/.
- **Azure:** **twardo** dla schwa wewnątrz słowa (/ə/ ma swój symbol; przykład w dokumentacji pokazuje /ə/ w NBest zamiast /ɛ/) [1][3]. Dla słabych form słów funkcyjnych zob. R2.

### G11. /θ ð/ — **priorytet: niski–średni**
- **Błąd:** zastępowanie przez [f s t v z d] [14] (W); zbitki /θ/ + /s/ (*strengths*, *months*) to jedno z najtrudniejszych miejsc nawet u zaawansowanych (12% poprawnych) [23].
- **Uzasadnienie:** poza LFC [6][7]; /f/–/θ/ ma najniższe FL u Browna [10] (W); błędy /θ/→/s/, /ð/→/z/ nie obniżały zrozumiałości [11]. Bardzo częste i słyszalne, więc nie zero.
- **Przykłady:** think /θɪŋk/ – sink /sɪŋk/; three /θri/ – tree /tri/; thin /θɪn/ – fin /fɪn/; they /ðeɪ/ – day /deɪ/; *IT:* thread /θrɛd/, method /ˈmɛθəd/.
- **Azure:** **twardo**, ale Microsoft potwierdził niestabilny wynik /θ/ w niektórych ciągach (*thigh*) [4].

### G12. /ʊ/–/u/ — **priorytet: niski**
- **Błąd:** jedno polskie [u] dla obu.
- **Uzasadnienie:** niskie FL (u Browna poniżej rangi 4) [9] (W).
- **Przykłady:** full /fʊl/ – fool /ful/; pull /pʊl/ – pool /pul/; look /lʊk/ – Luke /luk/; *IT:* push /pʊʃ/, input /ˈɪnpʊt/.
- **Azure:** **twardo** [3].

### G13. Pozostałe cechy polskiego akcentu — **priorytet: niski**
- **/r/:** drżące lub uderzeniowe [r] zamiast GA [ɹ] [14] (W). LFC wymaga obecności /r/ po samogłosce, a nie jego jakości [7]; GA jest rotyczny, więc polskie wymawianie /r/ po samogłosce jest tu zaletą. Azure: **twardo** tylko co do obecności /ɹ/; jakość orientacyjnie.
- **Ciemne /l/:** polskie jasne [l] [14] (W); poza LFC [7]. Azure: brak symbolu, **nie mierzy** [3].
- **„Twarde” /ʃ ʒ tʃ dʒ/ i zębowe /t d/:** [14] (W); FL /tʃ/–/dʒ/ niskie [9]. Azure: tylko orientacyjnie (te same symbole).
- **/h/ jako [x]:** obserwacja autorska; niski wpływ.

## 4. Akcent wyrazowy

### A1. Akcent w złym miejscu — **priorytet: średni**
- **Błąd:** u polskich studentów błędy przesuwają akcent głównie w lewo, na pierwszą sylabę; najsłabiej wypadają słowa z akcentem na drugiej sylabie (*computer*, *professor*, *develop*, *determine*), nie stwierdzono konsekwentnego przenoszenia polskiego akcentu na przedostatnią sylabę [17]. Często źle akcentowane: *area*, *event*, *success*, *professor*, *computer* [17]. Polacy słabo wykrywają świadomie zły akcent („głuchota akcentowa”) [18]. Zaawansowani mają z akcentem mniej problemów niż średniozaawansowani [23].
- **Uzasadnienie:** LFC uznaje akcent wyrazowy za niekonieczny [6][7]. Badania nad słuchaczem pokazują jednak, że zły akcent szkodzi zrozumiałości głównie wtedy, gdy zmienia jakość samogłoski; przesunięcie w prawo szkodzi bardziej niż w lewo (Field 2005, opis w [19]) [19]. Wniosek: ćwiczyć akcent razem ze schwa (G10), szczególnie w długich słowach IT.
- **Przykłady:** deVELop /dɪˈvɛləp/ (nie *DEvelop*); comPUter /kəmˈpjutɚ/; paRAMeter /pəˈræmətɚ/; reCORD (cz.) /rɪˈkɔrd/ – REcord (rz.) /ˈrɛkɚd/; aNALysis /əˈnæləsɪs/.
- **Azure:** **pomiar orientacyjny**. Wynik sylab nie ma znacznika akcentu [1]; akcent wchodzi tylko do całościowego `ProsodyScore` [1][2]. Pośrednio pomaga wynik głosek: zły akcent zwykle zmienia /ə/ w pełną samogłoskę, co Azure wyłapuje twardo (G10). Feedback jakościowy: wzorzec, shadowing, samoocena, komentarz Claude'a (zgodnie z ticketem 06).

## 5. Rytm i słabe formy

### R1. Rytm sylabiczny zamiast akcentowego — **priorytet: niski**
- **Błąd:** wszystkie sylaby podobnej długości i wagi; brak redukcji [13][14].
- **Uzasadnienie:** rytm akcentowy poza LFC [6][7]; Rojczyk i Porzuczek nie uważają rytmu za obowiązkowy element nauczania [13].
- **Przykłady:** *I WANT to GO to the OFfice* (słowa funkcyjne krótkie); *WHAT do you THINK*; *SEND it to me*.
- **Azure:** **pomiar orientacyjny** (`ProsodyScore`, częściowo `FluencyScore`) [1].

### R2. Pełne formy słów funkcyjnych — **priorytet: niski–średni**
- **Błąd:** u zaawansowanych Polaków brak akcentu na słowach funkcyjnych jest łatwy, ale redukcja jakości samogłoski (/tə/, /ən/, /əv/) jest niespójna [20].
- **Uzasadnienie:** poza LFC; nadużywanie słabych form może nawet szkodzić zrozumiałości [7] (W). Ważne głównie dla płynności i rozumienia ze słuchu.
- **Przykłady:** to /tə/, for /fɚ/, and /ən/, of /əv/, can /kən/ (*I can do it*); *a cup of coffee* /ə ˈkʌp əv ˈkɔfi/.
- **Azure:** **pomiar orientacyjny**. Dokumentacja nie mówi, czy wzorzec dla *to*, *of* zakłada formę słabą czy mocną; do sprawdzenia na nagraniach testowych.

## 6. Mowa łączona

### M1. Zwarcie krtaniowe zamiast łączenia — **priorytet: średni**
- **Błąd:** polskie wstawianie zwarcia krtaniowego przed słowem zaczynającym się od samogłoski (*George [ʔ]often*); Schwartz łączy je z ubezdźwięcznianiem końcowym i proponuje łączenie (spółgłoska końcowa jako początek następnej sylaby) jako cel nauczania [15].
- **Uzasadnienie:** sama asymilacja jest poza LFC [6], ale łączenie wspiera pozycję G2 (rdzeń LFC). Porzuczek dzieli błędy na globalne (dotyczące całych wypowiedzi) i lokalne (pojedyncze słowa); błędy globalne zaleca uczyć regułami [26].
- **Przykłady:** *check it out* /tʃɛk ɪt aʊt/; *log in* /lɔg ɪn/; *an issue* /ən ˈɪʃu/; *find out* /faɪnd aʊt/; *pick it up*.
- **Azure:** **pomiar orientacyjny**. Brak symbolu zwarcia krtaniowego [3]; pośrednio `UnexpectedBreak` i `FluencyScore` [1], a przy łączeniu zachowana dźwięczność /d g/ (G2) twardo.

### M2. Asymilacja i elizja — **priorytet: niski**
- **Błąd:** brak asymilacji, elizji i słabych form w produkcji; nauczanie przez Negotiation of Form dawało lepsze efekty niż wykład [21].
- **Uzasadnienie:** poza LFC [6][7]. Ważne bardziej do słuchania niż do zrozumiałości ucznia.
- **Przykłady:** *did you* [dɪdʒu]; *want to* [ˈwɑnə]; *next day* [nɛks deɪ]; *handbag* [ˈhæmbæg].
- **Azure:** **pomiar orientacyjny** (słownikowy wzorzec może karać formy zasymilowane; do sprawdzenia).

## 7. Intonacja (okrojona)

### I1. Akcent zdaniowy (nuclear stress) w złym miejscu — **priorytet: średni–wysoki**
- **Błąd:** akcent zdaniowy na ostatnim słowie z przyzwyczajenia albo na informacji już znanej; brak akcentu kontrastywnego. Brak badań pierwotnych dla Polaków w przeczytanych źródłach; Rojczyk i Porzuczek uważają błędy prozodyczne za główne źródło nieporozumień i trudne do nauczenia [13].
- **Uzasadnienie:** akcent zdaniowy i kontrastywny to rdzeń LFC [6][7].
- **Przykłady:** *I said the TEST server, not PROD*; *It's not a BUG, it's a FEATURE*; *I don't KNOW* vs *I don't know HIM*; *Did you deploy it? – I DID deploy it.*
- **Azure:** **pomiar orientacyjny** (brak pomiaru per słowo; tylko `ProsodyScore`) [1]. Feedback jakościowy.

### I2. Wąska skala tonu, monotonia — **priorytet: niski–średni**
- **Błąd:** polska mowa w sytuacjach formalnych jest mniej zróżnicowana tonalnie; najsłabszy student w badaniu stosował akcent tonalny mniej więcej w co trzeciej grupie zdaniowej [22].
- **Uzasadnienie:** ruch tonu poza LFC [6][7]; ważne dla wrażenia zaangażowania (prezentacje, spotkania).
- **Przykłady:** pytania tak/nie (*Is it ready?* ↗) vs pytania szczegółowe (*When is the release?* ↘); wyliczenia (*dev ↗, staging ↗ and prod ↘*).
- **Azure:** **pomiar orientacyjny**: flaga `Monotone` dla całej wypowiedzi [1].

## 8. Tabela zbiorcza katalogu

| Kod | Pozycja | Priorytet | LFC | FL | Azure |
|---|---|---|---|---|---|
| G1 | Aspiracja /p t k/ | wysoki | rdzeń | wysokie | orientacyjnie |
| G2 | Ubezdźwięcznianie końcowe + długość | wysoki | rdzeń | wysokie | twardo (głoska) / orient. (długość) |
| G3 | /ɪ/–/i/ | wysoki | rdzeń (długość) | wysokie | twardo |
| G4 | /æ/–/ɛ/ | wysoki | poza (jakość) | wysokie | twardo |
| G5 | /ɝ/ NURSE | wysoki | rdzeń | – | twardo |
| G6 | /oʊ/–/ɔ/–/ɑ/ | średni–wysoki | poza (jakość) | wysokie (/ɔ/–/oʊ/) | twardo |
| I1 | Akcent zdaniowy | średni–wysoki | rdzeń | – | orientacyjnie |
| G7 | /ʌ/ + pisownia | średni | poza | średnie | twardo |
| G8 | /ŋ/ + [g] | średni | rdzeń | ? | twardo |
| G9 | /w/–/v/ | średni | rdzeń | wysokie wg [10] | twardo |
| G10 | Schwa | średni | poza | – | twardo |
| A1 | Akcent wyrazowy | średni | poza | – | orientacyjnie |
| M1 | Łączenie vs zwarcie krtaniowe | średni | (wspiera rdzeń) | – | orientacyjnie |
| G11 | /θ ð/ | niski–średni | poza | niskie | twardo (niestabilne) |
| R2 | Słabe formy | niski–średni | poza | – | orientacyjnie |
| I2 | Skala tonu | niski–średni | poza | – | orientacyjnie |
| G12 | /ʊ/–/u/ | niski | poza | niskie | twardo |
| R1 | Rytm | niski | poza | – | orientacyjnie |
| M2 | Asymilacja, elizja | niski | poza | – | orientacyjnie |
| G13 | /r/, ciemne /l/, /ʃ tʃ/, /h/ | niski | poza / częściowo | niskie | orient. / nie mierzy |

Uwaga dla diagnozy (ticket 07): kolumna „Priorytet” to wartość startowa; w profilu mnoży się ją przez częstość błędu u ucznia.

## 9. Startowa lista słów do wymowy

Źródła: [24] = lista 50 słów Szpyry-Kozłowskiej i Stasiaka (z polską wymową błędną z artykułu), [23] = test zaawansowanych studentów, [17] = test akcentu Porzuczka i Rojczyka. Bez oznaczenia = dobór autorski według tych samych mechanizmów (pisownia, polskie zapożyczenie, akcent, pozycje katalogu); traktować jako hipotezę do sprawdzenia w diagnozie. IPA w symbolach Azure en-US; flap zaznaczony w nawiasie.

### IT (24)

| Słowo | GA IPA | Typowy błąd | Kod |
|---|---|---|---|
| data | /ˈdeɪtə/ ([ˈdeɪɾə]) | [ˈdata] z polskiego | G4/pisownia |
| database | /ˈdeɪtəbeɪs/ | [ˈdatabejs] | pisownia |
| cache | /kæʃ/ | [keʃ], [kaʃ], [ˈkaʃe] | G4 |
| Linux | /ˈlɪnəks/ | [ˈlinuks] | G3, G10 |
| Azure | /ˈæʒɚ/ | [aˈzur], [ˈejdʒur] | G4, G5 |
| width | /wɪdθ/ | [vit], [wit] | G9, G2, G11 |
| height | /haɪt/ | [xejt] | pisownia |
| suite | /swit/ | [sjut], [sujt] | pisownia |
| queue | /kju/ | [kweu], [kwi] | pisownia |
| router | /ˈraʊtɚ/ (też /ˈrutɚ/) | [ˈruter] z „r” drżącym | G5 |
| server | /ˈsɝvɚ/ | [ˈserver] | G5 |
| framework | /ˈfreɪmwɝk/ | [ˈfrejmwork] | G5 |
| developer | /dɪˈvɛləpɚ/ | [ˈdevɛloper] (akcent w lewo) [17] | A1, G10 |
| deploy | /dɪˈplɔɪ/ | [ˈdiplɔj] | A1 |
| parameter | /pəˈræmətɚ/ | [paraˈmetr] | A1, G10 |
| analysis | /əˈnæləsɪs/ | [anaˈlizis] | A1, G4 |
| repository | /rɪˈpɑzətɔri/ | [repoˈzitori] | A1 |
| method | /ˈmɛθəd/ | [ˈmetot] | G11, G2, G10 |
| thread | /θrɛd/ | [fret], [tret] | G11, G2 |
| authentication | /ɔˌθɛntɪˈkeɪʃən/ | [awtentiˈkejʃn] | G11, pisownia |
| Windows | /ˈwɪndoʊz/ | [ˈvindows] | G9, G6, G2 |
| debug | /diˈbʌg/ | [ˈdebak] | A1, G7, G2 |
| integer | /ˈɪntɪdʒɚ/ | [ˈinteger] z [g] | pisownia |
| variable | /ˈvɛriəbəl/ | [variˈejbl] | pisownia, A1 |

### Codzienne (28)

| Słowo | GA IPA | Typowy błąd | Kod / źródło |
|---|---|---|---|
| said | /sɛd/ | [sejt] | pisownia, G2 [24] |
| says | /sɛz/ | [sejs] | pisownia [24] |
| foreign | /ˈfɔrən/ | [foˈrejn] | pisownia, A1 [24] |
| comfortable | /ˈkʌmftɚbəl/ | [komforˈtejbl] | pisownia, A1 [24] |
| vegetables | /ˈvɛdʒtəbəlz/ | [vedʒeˈtejbls] | pisownia, A1 [24] |
| colonel | /ˈkɝnəl/ | [koˈlonel] | pisownia [24] |
| work | /wɝk/ | [work] | G5 [24] |
| walk | /wɔk/ | [wolk] | pisownia, G6 [24] |
| nurse | /nɝs/ | [nars] | G5 [24] |
| country | /ˈkʌntri/ | [ˈkawntri] | G7 [24] |
| climate | /ˈklaɪmət/ | [ˈklajmejt] | G10 [24] |
| captain | /ˈkæptən/ | [ˈkeptejn] | G4, G10 [24] |
| ancient | /ˈeɪnʃənt/ | [ˈenʃent] | pisownia [24] |
| lettuce | /ˈlɛtəs/ ([ˈlɛɾəs]) | [ˈletjus] | G10 [24] |
| steak | /steɪk/ | [stik] | pisownia [24] |
| sweat | /swɛt/ | [swit] | pisownia [24] |
| don't | /doʊnt/ | [dont] | G6 [24] |
| saw | /sɔ/ | [sow] | G6 [24] |
| certificate | /sɚˈtɪfɪkət/ | [serˈtifikejt] | G5, G10 [24] |
| surface | /ˈsɝfəs/ | [ˈserfejs] | G5, G10 [24] |
| ceiling | /ˈsilɪŋ/ | samogłoski [i]–[i] wyrównane, [g] na końcu | G3, G8 [23] |
| strengths | /strɛŋkθs/ | uproszczona zbitka | G11 [23] |
| event | /ɪˈvɛnt/ | [ˈivent] | A1 [17] |
| success | /səkˈsɛs/ | [ˈsukses] | A1, G10 [17] |
| area | /ˈɛriə/ | [aˈrea] | A1, pisownia [17] |
| determine | /dɪˈtɝmɪn/ | [ˈdetermajn] | A1, G5 [17] |
| receipt | /rɪˈsit/ | [reˈsipt] | pisownia (litera nieme) |
| Wednesday | /ˈwɛnzdeɪ/ | [ˈwednezdej] | pisownia, G9 |

## Otwarte kwestie (do sprawdzenia przy wdrożeniu)

1. **Aspiracja (G1):** czy brak przydechu obniża wynik /p t k/ lub daje /b d g/ w NBest. Bez tego G1 jest tylko orientacyjne, mimo wysokiego priorytetu. Test: 10 nagrań *pin/bin*, *town/down* z przydechem i bez.
2. **Słabe formy (R2) i asymilacja (M2):** czy wzorzec Azure dla *to*, *of*, *can* zakłada formę słabą; czy formy zasymilowane są karane.
3. **Długość samogłosek (G2, G3):** czy stosunek `Duration` samogłoski przed /d/ i /t/ da się użyć jako miary; brak normy od Microsoftu.
4. **Rangi Browna:** dokładne liczby dla /w/–/v/, /n/–/ŋ/, /ʌ/–/ɑ/ nie zostały zweryfikowane w oryginale (Brown 1988/1991 niedostępny).
5. **Słowa IT:** nie znaleziono badań pierwotnych o wymowie słownictwa IT przez Polaków; lista IT to hipoteza, którą ma potwierdzić lub odrzucić diagnoza w audycie.

## Źródła

1. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/how-to-pronunciation-assessment (Microsoft, dokumentacja Pronunciation Assessment)
2. https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/speech-service/pronunciation-assessment/transparency-note-pronunciation-assessment (Microsoft, Transparency Note)
3. https://learn.microsoft.com/en-us/azure/ai-services/speech-service/speech-ssml-phonetic-sets (Microsoft, zestawy fonetyczne; treść przeczytana z lustra https://docs.azure.cn/en-us/ai-services/speech-service/speech-ssml-phonetic-sets)
4. https://learn.microsoft.com/en-us/answers/questions/5707709/azure-speech-pronunciation-assessment-word-and-pho (Microsoft Q&A, odpowiedź moderatora Microsoft; forum)
5. https://eprints.soton.ac.uk/46170/ (Jenkins 2002, *Applied Linguistics* 23(1), opis i streszczenie)
6. https://pedagogie-archive.ac-orleans-tours.fr/fileadmin/user_upload/anglaisLP/dossier_ressources/global_english_teaching_pronunciation.pdf (Jenkins, „Global English and the teaching of pronunciation”, tekst autorki)
7. https://en.wikipedia.org/wiki/Lingua_Franca_Core (W; streszcza Jenkins 2002, s. 96–98, i krytykę)
8. https://www.frontiersin.org/articles/10.3389/fcomm.2021.627378 (W; Sewell 2021, opis Catforda, Browna, Munro i Derwing 2006)
9. http://www.pronunciationforteachers.com/uploads/6/0/5/9/60596853/key_concepts_functional_load_asewell.pdf (W; Sewell 2018, opis rang Browna)
10. https://jyx.jyu.fi/bitstreams/d793bd16-25bd-445a-82dc-67047df25cd7/download (W co do Browna; Tergujeff 2022)
11. https://discovery.ucl.ac.uk/id/eprint/10079887/1/LTR2019.pdf (Suzukida i Saito, *Language Teaching Research*)
12. https://core.ac.uk/download/235243802.pdf (Gilner i Morales, FL dla 10 000 najczęstszych słów)
13. https://core.ac.uk/download/477999735.pdf (Rojczyk i Porzuczek 2019, nauczanie wymowy polskich studentów anglistyki)
14. https://cejsh.icm.edu.pl/cejsh/element/bwmeta1.element.ojs-doi-10_25312_2391-5137_17_2022_17agb/c/articles-2191876.pdf.pdf (W co do katalogu błędów; Gralińska-Brawata 2022, za Sobkowiakiem 2004 i Śpiewak i Gołębiowską 2001)
15. https://dspace.uni.lodz.pl/handle/11089/9643 (Schwartz 2012, zwarcie krtaniowe i ubezdźwięcznianie w polskim angielskim)
16. https://core.ac.uk/download/197748921.pdf (Porzuczek 2012, timing; część teoretyczna)
17. https://czasopisma.uni.lodz.pl/research/article/download/2985/2596/10163 (Porzuczek i Rojczyk 2017, akcent wyrazowy u Polaków)
18. https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3485581/ (Domahs i in. 2012, „głuchota akcentowa” u Polaków)
19. https://www.frontiersin.org/articles/10.3389/fcomm.2021.628780 (Ghosh i Levis 2021; W co do Field 2005)
20. https://czasopisma.uni.lodz.pl/research/article/download/6408/6024/17834 (Barańska i Zając 2014, słabe formy)
21. https://doi.org/10.1515/rela-2016-0024 (Kul 2016, nauczanie mowy łączonej w polskiej klasie)
22. https://czasopisma.uni.lodz.pl/research/article/download/21535/21368/50486 (Klimczak-Pawlak i Waniek-Klimczak 2023, akcent tonalny)
23. https://czasopisma.uni.lodz.pl/research/article/download/7918/7806/20165 (Szpyra-Kozłowska 2012, źle wymawiane słowa u zaawansowanych)
24. https://czasopisma.uni.lodz.pl/research/article/download/8288/8195/21374 (Szpyra-Kozłowska i Stasiak 2010, „From focus on sounds to focus on words”)
25. https://hrcak.srce.hr/file/244993 (W; Josipović Smojver, recenzja Szpyra-Kozłowska *Pronunciation in EFL Instruction*)
26. https://rd.springer.com/chapter/10.1007/978-3-319-11092-9_10 (Porzuczek 2015, błędy globalne i lokalne; tylko streszczenie, oparte na liście Sobkowiaka 2001)
