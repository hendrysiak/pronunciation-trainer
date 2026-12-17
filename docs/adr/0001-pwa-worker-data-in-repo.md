# 0001: PWA + Cloudflare Worker, dane w prywatnym repo GitHub

Status: accepted (17.12.2026)

## Kontekst

Claude nie słyszy audio, więc ocenę wymowy robi Azure Pronunciation Assessment, a Claude jest tutorem. Jeden uczeń ćwiczy na telefonie i komputerze, chce minimum utrzymania i niskich kosztów, ale klucze (Azure, Anthropic, GitHub) nie mogą leżeć w przeglądarce, a narzędzie ma dać się kiedyś rozwijać.

## Decyzja

Statyczna PWA na GitHub Pages (publiczne repo z kodem i skillem). Cloudflare Worker za Cloudflare Access trzyma klucze, wydaje krótkie tokeny Azure (audio idzie prosto do Azure), woła Haiku 5.5 i zapisuje wyniki jako JSON do osobnego prywatnego repo GitHub. Projekt Claude na Pro czyta to repo do audytu i planu nauki.

## Rozważane alternatywy

- Sam projekt Claude lub artefakt: brak dostępu do audio i niepewny dostęp do mikrofonu oraz zewnętrznych API.
- Klucze w przeglądarce (bez backendu): prostsze, ale odrzucone ze względów bezpieczeństwa.
- Supabase / Firebase jako magazyn: odrzucone, bo dodają usługę; repo daje wersjonowanie i bezpośredni odczyt przez projekt Claude.

## Konsekwencje

- Dane w Git to nietypowy wybór: dobry dla jednego ucznia, zły dla wielu. Dlatego magazyn i silnik oceny są za adapterami, a każdy zapis ma identyfikator ucznia; przejście na bazę danych to wymiana adaptera.
- Worker jest jedyną granicą API, więc frontend i backend można wymieniać niezależnie.

## Aktualizacja (17.12.2026)

Raport z audytu i nowe cele generuje Worker (Sonnet 5.5 przez API) i zapisuje je do repo z danymi, bo projekt Claude tylko czyta repo, a cele muszą automatycznie trafić do kolejki w aplikacji. Projekt na Pro czyta raport i służy do rozmowy o planie nauki.
