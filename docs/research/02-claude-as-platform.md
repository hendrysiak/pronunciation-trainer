# Claude jako platforma dla trenera wymowy: research

Ticket: [02-claude-jako-platforma](../issues/02-claude-jako-platforma.md)
Data: 2026-12-16. Źródła: support.claude.com, platform.claude.com, claude.com oraz opis capabilities artefaktów, który zwraca narzędzie artefaktów Claude (runtime contract 0.2.110; to źródło first-party, ale nie publiczna strona WWW, więc oznaczam je jako **[capabilities]**).

## TL;DR

- **Claude nie słyszy wymowy.** We wszystkich udokumentowanych ścieżkach (tryb głosowy, dyktowanie w artefaktach, API) model dostaje **tekst z transkrypcji**, a nie audio. API nie przyjmuje audio jako wejścia. Ocenę wymowy (fonemy, akcent) musi więc robić osobny silnik ASR / pronunciation assessment. Claude może za to robić interpretację wyników, feedback, plan ćwiczeń i audyt.
- **Artefakty** potrafią sporo: trwałe dane (per osoba i współdzielone), wywoływanie Claude'a na koszt widza, TTS, dyktowanie mowy na tekst. Ale dyktowanie i TTS nie działają dla widzów spoza organizacji właściciela, a surowy dostęp do mikrofonu (MediaRecorder) nie jest udokumentowany.
- **Wielu uczniów:** współdzielenie projektów i skilli tylko na planach Team/Enterprise. Na Pro każdy uczeń musiałby mieć własne konto i własną kopię projektu/skilla.
- **Koszt:** subskrypcja Pro jest przeznaczona dla jednej osoby i nie może zasilać aplikacji dla innych. API (Haiku 5.5) jest za to bardzo tanie przy samym tekście: ułamki centa za jedną ocenę.

## 1. Projekty (Projects)

- Projekty to „self-contained workspaces with their own chat histories and knowledge bases”, z własnymi instrukcjami. Dostępne na wszystkich planach, ale na Free limit to 5 projektów. Tryb RAG dla dużej bazy wiedzy (do ok. 10× pojemności) jest dostępny na planach płatnych. Źródło: https://support.claude.com/en/articles/9517075-what-are-projects
- **Udostępnianie projektu innym osobom jest tylko na Team i Enterprise** (uprawnienia „Can view” / „Can edit”). Źródło: jw.
- Strona nie podaje stałych limitów rozmiaru bazy wiedzy i nie opisuje dostępności na mobile (**niepewne**, choć w praktyce projekty działają w aplikacjach mobilnych; nie znalazłem tego potwierdzonego w źródle).
- Dla nas: projekt „Trener wymowy” z instrukcjami (profil ucznia, GLOSSARY, materiały do testu poziomu) sprawdzi się jako **osobista** przestrzeń jednego ucznia. Na Pro nie da się go współdzielić; każdy uczeń kopiuje go ręcznie na własne konto.

## 2. Skille (Skills)

- Skille „extend Claude's capabilities by giving it access to specialized knowledge and workflows”. Dostępne na Free, Pro, Max, Ultra, Team i Enterprise, a także w Claude Code i (beta) w API przez code execution tool. **Wymagają włączonego code execution.** Źródło: https://support.claude.com/en/articles/12512180-use-skills-in-claude
- Własny skill wgrywa się jako ZIP (claude.ai/plugins → Upload plugin). Źródło: jw.
- **Udostępnianie skilli innym jest tylko na Team/Enterprise** (grupy: tylko Enterprise). Źródło: jw.
- Strona nie wspomina o skillach w aplikacjach mobilnych (**niepewne**).
- Dla nas: skill to dobry nośnik metodologii, np. ćwiczeń (pary minimalne, shadowing), rubryk oceny i procedury audytu. Ten sam skill działa w claude.ai, Claude Code i API, więc nie jest to praca stracona, nawet jeśli skończy się na aplikacji.

## 3. Artefakty

### 3.1 Trwałe dane
- Artefakt może przechowywać dane **osobiste** („Everyone's entries are kept separate”) lub **współdzielone** („Everyone sees and works with the same data”). Domyślny limit to 100 MB i 25 000 rekordów na artefakt, a pliki do 20 MB każdy (łącznie 1 GB). Przechowywanie danych wymaga planu Pro lub wyższego. Źródło: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
- [capabilities] `db`: ścieżka `data/users/<id>/` jest prywatna „even from the owner”. Można ustawiać reguły odczytu/zapisu per ścieżka. Dla niezalogowanych widzów `db` zwraca `null`.
- Dla nas: postępy ucznia (wyniki, transkrypcje, kolejka powtórek) da się technicznie trzymać w artefakcie. **Uwaga:** dane z prywatnej ścieżki są niewidoczne nawet dla właściciela, więc „nauczyciel widzi wyniki ucznia” wymaga świadomie zaprojektowanych reguł (np. ścieżka czytelna dla admina).
- Starszy artykuł z 2025 r. wymieniał „No persistent storage” jako ograniczenie (https://claude.com/resources/articles/claude-powered-artifacts). Jest nieaktualny: obecny artykuł pomocy opisuje storage.

### 3.2 Artefakt wywołujący Claude'a: kto płaci
- „No API keys are required, and there's no cost to you”. Zużycie „counts against each person's own plan limits rather than yours”. Źródło: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them oraz https://claude.com/resources/articles/claude-powered-artifacts (użytkownicy logują się własnym kontem Claude).
- [capabilities] `sample` przyjmuje tylko tekst (opcjonalnie obrazy) i zwraca tekst. **Audio nie da się przekazać.** Opcje to `modelTier` quick/default/complex, tool use do funkcji strony i opcjonalnie web search.
- Funkcja „Ask Claude” z poziomu artefaktu nie działa jeszcze w aplikacjach iOS/Android. Źródło: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them
- Dla nas: każdy uczeń musi mieć konto Claude, a Free może nie wystarczyć przy intensywnym użyciu (limity). To przenosi koszt na ucznia, co bywa zaletą (0 zł dla właściciela) albo barierą.

### 3.3 Mikrofon / MediaRecorder
- **Publiczne artykuły pomocy nie wspominają o dostępie do mikrofonu ani kamery w artefaktach.** Sprawdziłem artykuł o artefaktach, admin guide (https://support.claude.com/en/articles/16994751-artifacts-admin-guide-for-team-and-enterprise-plans) i instalację jako aplikacji (https://support.claude.com/en/articles/18516354-install-an-artifact-as-an-app). Aplikacja desktopowa z artefaktu może prosić o powiadomienia, skróty klawiszowe i „full access” do komputera, ale mikrofon nie jest wymieniony. Takie aplikacje nie działają na web ani mobile.
- [capabilities] Istnieje capability **`dictation`**: „turns the viewer's speech into text for the page”. Strona dostaje **tylko tekst** (zdarzenia `onPartial` / `onFinal`), a nie audio. Dyktowanie działa tylko w przeglądarce Chromium i w aplikacji desktopowej, nie na mobile. Do tego: „Viewers outside the artifact's organization never get it”.
- [capabilities] Istnieje capability **`tts`**: odczyt tekstu głosem Claude'a (4 głosy, tempo 0.7–1.5, `language: "en"`). Też: „outside viewers get `null`”.
- **Niepewne:** czy surowe `getUserMedia` / `MediaRecorder` działa w sandboxie artefaktu. Nie znalazłem źródła, które by to potwierdzało lub wykluczało. Nawet gdyby działało, nagrania nie ma czym ocenić w obrębie Claude'a: `sample` nie przyjmuje audio, a artefakty nie mogą swobodnie wołać zewnętrznych API (ograniczenia sieciowe nie są publicznie opisane, stary artykuł podawał „No external API calls (yet)”).
- **Niepewne:** co oznacza „organizacja” na planie Pro. Prawdopodobnie to osobista organizacja właściciela, czyli uczniowie na własnych kontach Pro/Free byliby „outside viewers” i **nie dostaliby ani dyktowania, ani TTS**. Trzeba to zweryfikować testem.

### 3.4 Udostępnianie
- Opcje: „Only you”, „Anyone with the link” (na Free tylko docs/slides/sheets i konto starsze niż 30 dni; na Pro i wyżej pełne), zaproszenia e-mail (beta, Pro i wyżej), udostępnianie w organizacji (Team/Enterprise). Większość artefaktów z linkiem otwiera się bez logowania. Źródło: https://support.claude.com/en/articles/9547008-share-artifacts
- Ale: `db` wymaga zalogowania, `sample` liczy się w limitach widza (wymaga konta), a dyktowanie i TTS są niedostępne dla widzów spoza organizacji.
- Na mobile artefakty można oglądać i edytować, ale ustawienia udostępniania zmienia się tylko na web/desktop. Źródło: https://support.claude.com/en/articles/17153992-what-are-artifacts-and-how-do-i-use-them

## 4. Tryb głosowy (mobile)

- „Your speech is converted to text, the recording is deleted, and the transcript is saved in your chat history.” Źródło: https://support.claude.com/en/articles/11101966-use-voice-mode
- Czyli **Claude dostaje transkrypcję, nie audio**. Strona nie mówi wprost, czy pod spodem jest STT + model tekstowy, ale opis wskazuje na transkrypcję. Nie ma żadnej wzmianki o ocenie wymowy. Transkrypcja z ASR zwykle „poprawia” błędy wymowy do najbliższego słowa, więc ukrywa dokładnie to, co chcemy mierzyć (to wniosek, nie cytat).
- Dostępny na wszystkich planach, iOS/Android/desktop/web. Zużycie liczy się do zwykłych limitów planu. Źródło: jw.
- Do czego się nada: swobodna konwersacja („symulacja spotkania IT”) jako ćwiczenie płynności, a feedback do słownictwa i gramatyki daje transkrypcja. **Nie nada się do oceny wymowy.**

## 5. Audio w API

- Files API i content blocks obsługują PDF, plain text i obrazy (jpeg/png/gif/webp) oraz `container_upload` dla code execution. **Audio nie jest obsługiwane jako wejście modelu.** Źródło: https://platform.claude.com/docs/en/build-with-claude/files
- Oficjalny cookbook do aplikacji głosowej używa zewnętrznego STT (ElevenLabs), a Claude dostaje transkrypcję: „Send the transcribed text to Claude”. Źródło: https://platform.claude.com/cookbook/third-party-elevenlabs-low-latency-stt-claude-tts
- Teoretyczna furtka: plik audio wgrany przez `container_upload` do code execution, a w kontenerze skrypt (np. analiza w Pythonie). **Niepewne**, czy w kontenerze są potrzebne biblioteki/modele (Whisper, aligner fonemów) i czy wystarczy na nie zasobów. Nie badałem tego, ale to raczej nie jest kierunek „minimum utrzymania”.
- Cennik nie zawiera żadnych pozycji audio/speech. Źródło: https://platform.claude.com/docs/en/about-claude/pricing

## 6. Claude Code

- Claude Code jest w Pro, a limity są **wspólne** z claude.ai: „all activity in both tools counts against the same limits”. Źródło: https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan
- Rola w projekcie: **narzędzie do budowy** aplikacji przez Łukasza (zgodne z podziałem pracy z mapy) i do lokalnych pipeline'ów (np. skrypt z lokalnym ASR). Skille z claude.ai działają też w Claude Code. To nie jest środowisko dla uczniów.

## 7. Pro vs API: koszty

- **Pro:** 20 USD/mies. (ceny lokalne tam, gdzie są obsługiwane), z limitem 5-godzinnym i tygodniowym, wspólnym dla wszystkich modeli i dla Claude Code. Źródło: https://support.claude.com/en/articles/8325606-what-is-the-pro-plan. Strona nie podaje ceny w PLN. Przy kursie ok. 3,6–4 zł/USD to ok. 75–80 zł plus ewentualny VAT (**szacunek**), czyli więcej niż budżet 50 zł. Ma sens tylko dlatego, że Łukasz i tak już płaci za Pro.
- Plan jest opisany jako subskrypcja „for individual consumers”. Do intensywnego lub programistycznego użycia Anthropic kieruje do Console i kredytów API. Źródło: jw. **Subskrypcja Pro nie jest sposobem na zasilenie aplikacji dla innych osób.** Wyjątek to artefakty, gdzie każdy płaci własnym planem.
- **API (USD / mln tokenów, wejście/wyjście):** Haiku 5.5 0,10 / 0,50 (prompty ≤100k), Sonnet 5.5 2 / 10, Opus 5.5 4 / 20, Batch −50%, cache hit 0,1× lub mniej. Źródło: https://platform.claude.com/docs/en/about-claude/pricing
- Szacunek (mój): jedna ocena z feedbackiem to ok. 2000 tokenów wejścia i 500 wyjścia, co na Haiku 5.5 daje ok. 0,00045 USD, czyli ok. 1000 ocen za ok. 0,45 USD. Na Sonnet 5.5 to ok. 0,009 USD za ocenę, czyli ok. 9 USD za 1000. **Tekstowa część dla kilku uczniów mieści się z zapasem w 50 zł/mies.** Głównym kosztem będzie zewnętrzny silnik oceny wymowy, poza Claude'em.

## 8. Czy da się obsłużyć wielu uczniów?

| Ścieżka | Wielu uczniów? | Nagrywanie / ocena wymowy? |
|---|---|---|
| Projekt + skill na Pro | Tylko przez ręczne kopie na kontach uczniów (sharing tylko Team/Enterprise) | Nie: tryb głosowy daje transkrypcję |
| Artefakt z `db` + `sample` | Tak, każdy uczeń zalogowany własnym kontem, płaci swoim planem | Nie: dyktowanie daje tekst i (prawdopodobnie) nie działa dla uczniów spoza organizacji; brak audio do Claude'a |
| Plan Team | Tak (współdzielone projekty, skille, artefakty w organizacji) | Dalej brak oceny audio. Do tego minimum stanowisk i cena poza budżetem (nie sprawdzałem cennika Team) |
| Własna aplikacja + API | Tak, pełna kontrola kont | Tak, jeśli dołożymy zewnętrzny ASR / pronunciation assessment, a Claude robi feedback |

## Rekomendacja: co Claude uniesie, a czego nie

**Uniesie:**
- Mózg dydaktyczny: skille z metodologią (pary minimalne, shadowing, czytanie, swobodna wypowiedź), rubryki, audyt umiejętności, interpretację wyników oceny wymowy i generowanie spersonalizowanych ćwiczeń w kontekście IT. Najlepiej przez API (Haiku 5.5, tanio), z tym samym skillem w claude.ai i Claude Code.
- Konwersację głosową (tryb głosowy) jako ćwiczenie płynności i słownictwa, bez oceny wymowy.
- Prototyp UI jako artefakt dla właściciela (TTS, dyktowanie, `db`), żeby szybko sprawdzić przepływ ćwiczeń.
- Budowę aplikacji przez Claude Code w ramach istniejącej subskrypcji Pro.

**Nie uniesie:**
- **Oceny wymowy z audio.** Żaden produkt Claude nie przekazuje modelowi dźwięku, więc potrzebny jest osobny silnik (lokalny lub chmurowy; to temat na osobny ticket).
- Wieloużytkownikowego produktu na samej subskrypcji Pro: sharing projektów i skilli wymaga Team/Enterprise, a funkcje głosowe artefaktów nie działają dla widzów spoza organizacji.
- Twardej gwarancji kasowania nagrań i kontroli danych uczniów. To łatwiej zapewnić we własnej aplikacji.

**Wniosek:** hybryda. Własna lekka aplikacja (nagrywanie + zewnętrzny ASR/ocena wymowy + konta), w której Claude przez API robi feedback i audyt, a metodologia żyje w skillu. Do weryfikacji testem: (1) czy `getUserMedia` działa w artefakcie, (2) czy uczeń na osobnym koncie Pro dostaje `dictation`/`tts` w udostępnionym artefakcie.
