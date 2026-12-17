# Research 04: przykłady z prawdziwych nagrań i książki z audio. Źródła, licencje, synchronizacja

Ticket: [../issues/04-klipy-i-ksiazki-zrodla.md](../issues/04-klipy-i-ksiazki-zrodla.md)
Data: 2026-12-16. Źródła pierwotne: regulaminy, dokumentacja i ustawy. Każde twierdzenie ma link.
Zastrzeżenie: to nie jest porada prawna. Przy monetyzacji warto skonsultować się z prawnikiem.

## TL;DR

- **PlayPhrase.me nie ma API, ani darmowego, ani płatnego**, i zabrania komercyjnego wykorzystania klipów. Legalnie można tylko linkować do serwisu.
- **YouGlish** ma oficjalny widget i JS API. Użycie komercyjne (w tym zarabianie na reklamach) i użycie w aplikacji mobilnej wymagają wyraźnej zgody lub płatnego planu. Nie wolno cache'ować treści.
- **Własne wycinanie klipów z YouTube jest zakazane** przez politykę YouTube API: nie wolno pobierać treści ani oddzielać ścieżki audio od wideo.
- **Książki:** najlepiej łączyć tekst ze **Standard Ebooks** (CC0) z audio z **LibriVox** (domena publiczna, także do użytku komercyjnego). Najpierw trzeba odfiltrować tytuły chronione w UE. Obowiązuje tam zasada życie autora + 70 lat, a nie amerykańska reguła „96 lat od publikacji”.
- **Synchronizacja:** whisperX (BSD-2) daje znaczniki czasu dla pojedynczych słów. aeneas (AGPL, ostatnie wydanie z 2017) wystarcza do zdań. API `forced_align` w torchaudio jest wycofywane.

---

## 1. Przykłady wymowy z prawdziwych nagrań

### 1.1 PlayPhrase.me

| Aspekt | Stan | Źródło |
|---|---|---|
| API | Brak. Polityka wprost mówi, że nie ma „public or private API access, either free or paid” | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Cel | Edukacja i badania. Klipy mają zwykle kilka sekund, maksymalnie ok. 8 s, każdy linkuje do IMDb | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Komercja | Brak sprzedaży i licencjonowania materiałów. Klipów nie wolno sprzedawać, licencjonować ani redystrybuować jako samodzielnych bibliotek | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Pobieranie | Użytkownik może pobrać klip z dopiskiem „for personal and educational use only”. Udostępnianie dozwolone tylko niekomercyjnie | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Podstawa prawna | Amerykański fair use (§107). Serwis usuwa treści na zgłoszenie DMCA w ciągu ok. 24 h | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |
| Osadzanie (embed) | Polityka nic o nim nie mówi | [Fair Use Policy](https://www.playphrase.me/fair-use-policy.html) |

**Wniosek:** PlayPhrase nadaje się wyłącznie jako zewnętrzny link typu „zobacz tę frazę w filmach”, który użytkownik otwiera sam. Scrapowanie, pobieranie klipów do aplikacji albo budowanie na nich bazy jest wykluczone. Klipy pochodzą z filmów, więc prawa mają studia, a obrona PlayPhrase opiera się na amerykańskim fair use. To nie przenosi się na naszą aplikację ani na prawo polskie. W polskiej ustawie odpowiednikami są prawo cytatu (art. 29) i użytek dydaktyczny instytucji oświatowych (art. 27), a oba mają wąski zakres ([ustawa o prawie autorskim, tekst ELI](https://eli.gov.pl/api/acts/DU/1994/83/text.html)).

### 1.2 YouGlish

**Technicznie** ([JS API docs](https://youglish.com/api/doc/js-api), [widget](https://ar.youglish.com/api/doc/widget)):
- Skrypt `https://youglish.com/public/emb/widget.js`, następnie `new YG.Widget(...)` i `widget.fetch(query, "english", accent)`.
- Dostępne akcenty angielskie: `us`, `uk`, `aus`, `ca`, `ie`, `sco`, `nz`. Opcja `us` pasuje do naszego wzorca General American.
- Zdarzenia: `onCaptionChange` (zwraca tekst napisu z zaznaczoną frazą), `onVideoChange`, `onFetchDone` i inne. To wystarczy do ćwiczenia „posłuchaj, jak to mówią native speakerzy na konferencjach IT”.
- Klucz partnera ustawia się przez `YG.setParnterKey(key)` (tak w dokumentacji). Wydaje go YouGlish.
- Dokumentacja zaznacza, że **użycie komercyjne wymaga wyraźnej zgody** YouGlish, tak samo **użycie w aplikacji mobilnej**. Powyżej 1 mln wyświetleń dziennie trzeba się kontaktować. Trzeba też linkować regulamin YouTube i politykę prywatności Google.

**Regulamin** ([YouGlish API Terms](https://youglish.com/api/terms)):
- Licencja jest „limited, non-exclusive, non-transferable, revocable” (pkt 5.1). Samodzielny produkt do wyszukiwania wymowy wymaga wcześniejszej zgody (pkt 6.2).
- Komercja jest dozwolona tylko wtedy, gdy obejmuje ją wykupiony plan (pkt 5.2). Za komercję uznaje się każdą płatność, **również przychód z reklam** (pkt 1.3).
- Opłata miesięczna zależy od planu, limity zapytań też (pkt 8, 17). Płatności nie są zwracane (pkt 18.1). Konkretnych cen nie zweryfikowałem, bo strona z cennikiem nie była dostępna w wynikach.
- **Zakaz systematycznego kopiowania i pobierania** (7.1.1) oraz **zakaz cache'owania**, poza cache sesji użytkownika (7.1.2).
- Trzeba informować użytkowników, że treści są chronione prawem autorskim (15.2), i nie wolno ukrywać, że pochodzą z YouGlish (7.1.6).
- Akceptujemy także regulamin YouTube (pkt 3).

### 1.3 YouTube bezpośrednio (wariant „zbudujmy własne YouGlish”)

[YouTube API Services Developer Policies](https://developers.google.com/youtube/terms/developer-policies):
- Bez pisemnej zgody YouTube nie wolno „download, import, backup, cache, or store copies” treści audiowizualnych ani udostępniać ich offline (III.E.1).
- Nie wolno „separate, isolate, or modify the audio or video components” (III.I.7) ani modyfikować czy blokować odtwarzacza (III.I.6).

[Required Minimum Functionality](https://developers.google.com/youtube/terms/required-minimum-functionality): odtwarzacz musi mieć co najmniej 200×200 px, nie wolno go niczym zasłaniać ani nakładać na niego overlayów, a autoplay jest dozwolony tylko wtedy, gdy ponad połowa odtwarzacza jest widoczna.

**Wniosek:** wycinanie samego audio z YouTube do ćwiczeń (np. do shadowingu fragmentu) jest zakazane. Wolno co najwyżej osadzić oficjalny odtwarzacz z parametrami start i end, w niezmienionej formie. YouGlish to w praktyce gotowa i legalna nakładka na ten mechanizm.

### 1.4 Alternatywa pod własną kontrolą: korpus z nagrań w domenie publicznej

Nagrania LibriVox są w domenie publicznej i wolno ich używać dowolnie, także komercyjnie, z cięciem i remiksowaniem włącznie ([LibriVox wiki: Copyright and Public Domain](https://wiki.librivox.org/index.php/Copyright_and_Public_Domain)). Wystarczy przepuścić je przez whisperX (sekcja 3), żeby dostać indeks słów i fraz ze znacznikami czasu. Wtedy dla słowa czy frazy można odtworzyć wiele różnych głosów, bez ograniczeń licencyjnych i bez internetu.
Minusy: to mowa czytana, a nie spontaniczna, prawie bez słownictwa IT i spotkaniowego. Akcenty lektorów są mieszane, więc trzeba ręcznie wybrać lektorów z akcentem GA (ocena własna, niezweryfikowana źródłem).

---

## 2. Książki po angielsku z audio (styl Ewa)

**Punkt odniesienia:** według opisu w App Store EWA ma ponad 10 tys. książek z audio, dobór według poziomu oraz tłumaczenie słowa po dotknięciu z dodaniem do listy „do nauki” ([EWA, App Store PL](https://apps.apple.com/pl/app/id1200778841?l=en-gb)). Opis nie mówi, czy tekst jest synchronizowany z audio.

### 2.1 Teksty

**Standard Ebooks** ([Standard Ebooks and the public domain](https://standardebooks.org/about/standard-ebooks-and-the-public-domain)):
- Własny wkład (korekta, znaczniki, okładki) jest przekazany do domeny publicznej na licencji **CC0 1.0**, i to dla całych plików ebooków.
- Teksty są „thought to be in the public domain in the United States”, czyli status poza USA nie jest gwarantowany.
- Dostępne są paczki zbiorcze i feedy (linki w stopce, szczegółów nie weryfikowałem).
- Zaleta praktyczna: czysty, poprawiony tekst w XHTML, łatwy do podziału na zdania.

**Project Gutenberg** ([licencja](https://www.gutenberg.org/policy/license.html), [Terms of Use](https://gutenberg.org/policy/terms_of_use)):
- Dla dzieł wolnych w USA tekst można dowolnie wykorzystywać, także komercyjnie, **pod warunkiem usunięcia wszystkich odniesień do „Project Gutenberg”** (pkt 1.C). Kto zachowa nazwę i pobiera opłaty, płaci **20% zysku brutto** (pkt 1.E.8).
- Licencja jest pisana pod prawo USA. Poza USA trzeba sprawdzić prawo lokalne (pkt 1.D).
- Serwis jest „intended for human users only”, a automaty dostają blokady IP. Przy pobieraniu więcej niż ok. 100 książek dziennie trzeba korzystać z mirrorów i katalogu offline. Aplikacje z dużym ruchem powinny hostować własny katalog.

### 2.2 Audio: LibriVox

[LibriVox wiki: Copyright and Public Domain](https://wiki.librivox.org/index.php/Copyright_and_Public_Domain):
- Lektorzy przekazują swoje nagrania do domeny publicznej. Użycie komercyjne jest wprost dozwolone, a przypisanie autorstwa nie jest wymagane (choć mile widziane).
- LibriVox kieruje się prawem USA. Przyjmuje teksty opublikowane co najmniej 96 lat temu, teksty rządu USA oraz teksty, które PG uznał za wolne.
- **Nie gwarantuje** statusu poza USA. W krajach z zasadą „życie + 50/70 lat” dzieło może nadal być chronione. Tłumaczenia i opracowania mają własną ochronę.
- API: LibriVox zapowiadał przebudowę API i odsyła do wątku na forum ([post z 2013](https://librivox.org/2013/01/26/calling-app-developers-testing-new-librivox-api/)). Aktualnego endpointu nie zweryfikowałem w źródle pierwotnym, więc przed implementacją trzeba sprawdzić wątek na forum.

### 2.3 ⚠️ Prawo autorskie: USA a Polska i UE (najważniejsze ograniczenie)

- W UE autorskie prawa majątkowe trwają **przez życie autora i 70 lat po jego śmierci**, niezależnie od daty publikacji ([dyrektywa 2006/116/WE, art. 1](https://eur-lex.europa.eu/eli/dir/2006/116/oj/pol)). Polska ustawa wdraża tę dyrektywę. Pierwotne brzmienie art. 36 z 1994 r. mówiło o 50 latach ([tekst ustawy z 1994](https://eli.gov.pl/api/acts/DU/1994/83/text.html)), a obecnie obowiązuje 70 zgodnie z dyrektywą.
- Kryterium USA, czyli publikacja co najmniej 96 lat temu (wiki LibriVox powyżej), i kryterium UE (życie + 70) **nie pokrywają się**. Przykład ilustracyjny: powieść z 1926 r. autora zmarłego w 1961 r. jest wolna w USA, ale w UE chroniona do końca 2031 r.
- Aplikacja udostępnia treści uczniom w Polsce, więc **każdy tytuł musi spełniać oba kryteria**: tekst wolny w USA (bo z takiego wychodzą SE, PG i LibriVox) i autor zmarły ponad 70 lat temu. Dotyczy to też autorów przedmów i tłumaczy, jeśli są w tekście.
- Nagranie LibriVox to osobny przedmiot ochrony (wykonanie lektora). Tu nie ma problemu, bo lektor zrzekł się praw na rzecz domeny publicznej.
- Praktycznie: wystarczy w pipeline'ie filtr po roku śmierci autora (Standard Ebooks i PG podają metadane autorów) plus lista wyjątków sprawdzanych ręcznie.

---

## 3. Synchronizacja tekstu z nagraniem (forced alignment)

| Narzędzie | Licencja | Poziom | Stan | Źródło |
|---|---|---|---|---|
| **whisperX** | BSD-2-Clause | słowa (Whisper + wyrównanie wav2vec2) | aktywny. GPU <8 GB dla large-v2 albo CPU z int8 | [GitHub m-bain/whisperx](https://github.com/m-bain/whisperx) |
| **aeneas** | AGPL v3 | dowolne fragmenty, autor zaznacza „not designed for word-level”. Wyjście m.in. JSON, SMIL (EPUB3 Media Overlays), VTT, TextGrid | ostatnie wydanie 1.7.3.0 z 16.03.2017, testowane na Pythonie 2.7 i 3.5. Wymaga eSpeak i FFmpeg | [PyPI aeneas](https://pypi.org/project/aeneas/) |
| **torchaudio `forced_align` + MMS_FA** | (licencji modelu nie podano na stronie) | tokeny i słowa dla znanego transkryptu | **deprecated w 2.8, usunięte w 2.9** | [samouczek torchaudio 2.8](https://docs.pytorch.org/audio/2.8/tutorials/ctc_forced_alignment_api_tutorial.html) |
| **Montreal Forced Aligner** | (licencji nie podano na stronie modeli) | fonemy i słowa. Model `english_us_arpa` trenowany na LibriSpeech | aktywny | [MFA: Pretrained models](https://montreal-forced-aligner.readthedocs.io/en/latest/user_guide/models/index.html) |

Uwagi:
- whisperX najpierw transkrybuje, a potem wyrównuje. Wyrównanie *znanego* tekstu (z ebooka) nie jest udokumentowane, choć `whisperx.align` przyjmuje segmenty, które można podać samemu ([README](https://github.com/m-bain/whisperx)). Prostszy wariant to transkrypcja Whisperem i dopasowanie wyniku do tekstu ebooka (diff), który i tak trzeba zrobić, bo lektorzy LibriVox czytają wstępy i formułki.
- Modele wyrównujące wav2vec2 mają własne licencje, a README ich nie podaje ([README](https://github.com/m-bain/whisperx)). Trzeba to sprawdzić przed użyciem komercyjnym.
- AGPL w aeneas: przy usłudze sieciowej, która *modyfikuje* aeneas, trzeba udostępnić kod. Uruchamianie go offline w pipeline'ie i serwowanie tylko gotowych plików JSON jest bezpieczniejsze (interpretacja własna).
- MFA daje granice fonemów. To przydaje się poza książkami, np. do porównania wymowy ucznia z wzorcem (powiązanie z ticketami o ocenie wymowy).

**Proponowany pipeline (offline, raz na książkę):** tekst SE (XHTML) → podział na zdania → audio LibriVox (MP3 rozdziałów) → whisperX ze znacznikami czasu słów → dopasowanie do tekstu SE → JSON `{zdanie, słowa[{w, start, end}]}` → statyczny hosting. Czytnik w aplikacji podświetla bieżące słowo, a po dotknięciu słowa odtwarza je lub całe zdanie, tłumaczy i dodaje do powtórek. Dzięki temu przy czytaniu nie ma kosztów serwera.

---

## 4. Rekomendacja

1. **Przykłady z prawdziwych nagrań, etap 1 (MVP):** wystarczą linki zewnętrzne „Posłuchaj na YouGlish (US)” i „Zobacz w filmach (PlayPhrase)”, które otwierają się w nowej karcie. Zero ryzyka prawnego i zero integracji. **Nie scrapujemy** PlayPhrase ani YouTube ([PlayPhrase](https://www.playphrase.me/fair-use-policy.html), [YouTube policies](https://developers.google.com/youtube/terms/developer-policies)).
2. **Etap 2:** osadzony widget YouGlish z `accent=us` w wersji webowej. Przed wdrożeniem trzeba **napisać do YouGlish** po klucz partnera i ustalić plan. Jest to obowiązkowe przy użyciu w aplikacji mobilnej i przy jakiejkolwiek monetyzacji, nawet reklamowej ([dokumentacja](https://youglish.com/api/doc/js-api), [regulamin](https://youglish.com/api/terms)). W regulaminie aplikacji trzeba umieścić informację o prawach autorskich i linki do regulaminu YouTube i polityki prywatności Google.
3. **Książki:** budujemy własny, mały katalog wyselekcjonowanych tytułów (na start 10–30, klasyka plus literatura faktu i eseje bliższe językowi zawodowemu). Tekst bierzemy ze **Standard Ebooks** (CC0), audio z **LibriVox** (domena publiczna), z ręcznie wybranymi lektorami z akcentem amerykańskim. Każdy tytuł przechodzi przez **filtr podwójnej domeny publicznej: wolny w USA i autor zmarły ponad 70 lat temu**. Gutenberga używamy tylko jako zapasowego źródła i usuwamy z tekstów wszystkie odniesienia do PG.
4. **Synchronizacja:** whisperX offline (BSD-2) daje znaczniki czasu słów i statyczny JSON. aeneas jest opcjonalny, tylko do zdań. Nie opieramy się na `torchaudio.forced_align`, bo zostało usunięte w 2.9. MFA rozważamy później, do analizy na poziomie fonemów.
5. **Opcjonalnie:** z tych samych nagrań LibriVox z wyrównaniem słów da się zbudować własny indeks „to słowo w wykonaniu wielu lektorów”. To legalny substytut PlayPhrase pod naszą pełną kontrolą (także offline i komercyjnie), ale z mową czytaną, a nie spotkaniową.
