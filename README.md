# Punktualnik

Ewidencja czasu pracy, nadgodzin i zadań: kiosk dotykowy do odbijania kart
w dziale, timer zadań na koncie pracownika, wnioski o nadgodziny i raporty
kierownika. Next.js 16 (pages router), SQLite przez `better-sqlite3`, Tailwind.
Wygląd opisuje rozdział [System wizualny](#system-wizualny).

## Ściąga — wszystkie komendy

Wszystkim zarządza się z linii poleceń, z katalogu aplikacji (na serwerze: po SSH).
Skrypt admina używa tej samej bazy co aplikacja i **nie wymaga restartu ani builda** —
zmiany widać od razu po odświeżeniu strony.

> Przy `npm run admin` pamiętaj o `--` przed argumentami, inaczej npm zje je po drodze.
> Zamiennie działa `node scripts/admin.js <komenda>`.
> Samo `npm run admin` (bez argumentów) wypisuje tę samą listę komend.

### Konta pracowników

| Komenda | Co robi |
|---|---|
| `npm run admin -- list` | wszyscy użytkownicy: sekcja, rola, obsługiwane sekcje, status |
| `npm run admin -- pending` | tylko konta czekające na aktywację |
| `npm run admin -- activate <email\|id>` | aktywuje konto (dopiero wtedy można się zalogować) |
| `npm run admin -- deactivate <email\|id>` | blokuje konto, nie kasując danych |
| `npm run admin -- passwd <email\|id> <noweHaslo>` | ustawia nowe hasło (min. 10 znaków) |
| `npm run admin -- passwd-audit` | kto ma jeszcze hasło policzone starymi parametrami ([szczegóły](#hasła)) |
| `npm run admin -- section <email\|id> <slug>` | przenosi pracownika do innej sekcji |
| `npm run admin -- api-keys <email\|id>` | klucze API konta: nazwa, uprawnienia, stan, ostatnie użycie ([szczegóły](#api-zadań)) |
| `npm run admin -- api-key-revoke <numer>` | odwołuje jeden klucz API |
| `npm run admin -- user-delete <email\|id>` | liczy wpisy konta; z `--force` kasuje je razem z kontem, z `--scal-z <email\|id>` przepina na inne konto ([szczegóły](#usuwanie-konta)) |

### Role i dostępy

| Komenda | Co robi |
|---|---|
| `npm run admin -- role <email\|id> user` | pracownik: własne karty, nadgodziny i zadania |
| `npm run admin -- role <email\|id> editor` | wspólny kiosk: obsługa kart czasu sekcji (zadań nie raportuje) |
| `npm run admin -- role <email\|id> manager` | kierownik: nadgodziny, urlopy, dzień zespołu, projekty, raport zadań, korekta kart czasu, eksporty |
| `npm run admin -- sections <email\|id>` | pokazuje, które sekcje obsługuje kierownik |
| `npm run admin -- sections <email\|id> <a,b,c>` | ustawia je (podmienia całą listę) |
| `npm run admin -- sections <email\|id> -` | czyści przypisania |

**Rola siedzi w tokenie JWT — po jej zmianie użytkownik musi się wylogować i zalogować
ponownie.** Kierownik bez przypisanych sekcji nie widzi nikogo (celowo).

### Działy

| Komenda | Co robi |
|---|---|
| `npm run admin -- section-list` | aktywne sekcje wraz z liczbą pracowników |
| `npm run admin -- section-list --all` | także wyłączone |
| `npm run admin -- section-add <slug> <Etykieta>` | tworzy nowy dział |
| `npm run admin -- section-label <slug> <Etykieta>` | zmienia nazwę widoczną w formularzu |
| `npm run admin -- section-off <slug>` | zdejmuje z rejestracji (dane i dostępy zostają) |
| `npm run admin -- section-on <slug>` | przywraca do wyboru |

`slug` (`magazyn`) to klucz techniczny i adres strony kart `/time/magazyn` — **niezmienny**.
`Etykieta` (`Magazyn Centralny`) to nazwa dla ludzi, do zmiany w każdej chwili.
Szczegóły: [Sekcje (działy)](#sekcje-działy).

### Uruchamianie i wdrożenie

| Komenda | Co robi |
|---|---|
| `npm run dev` | serwer deweloperski (localhost:3000), przeładowuje kod na bieżąco |
| `npm run build` | build produkcyjny — **wymagany po każdej zmianie kodu** |
| `npm run start` | uruchamia zbudowaną aplikację |
| `npm run lint` | ESLint |
| `node scripts/loadtest.js` | test obciążeniowy uruchomionej aplikacji (patrz niżej) |
| `APITEST_DB=<kopia> node scripts/apitest.js` | test API zadań na lokalnej kopii bazy ([szczegóły](#api-zadań)) |
| `npm run migrate:airtable -- --dry-run` | jednorazowa migracja kont z Airtable (podgląd) |
| `npm run mail:test -- adres@example.pl` | test poczty wychodzącej: sprawdza logowanie do SMTP-a i wysyła jedną wiadomość |

Aplikację prowadzi `pm2`. Pełna sekwencja: [Wdrożenie na Mikrus](#wdrożenie-na-mikrus).

### Typowe scenariusze

```bash
# Nowy pracownik (formularz /users/register wypełnił ktoś zalogowany)
npm run admin -- pending
npm run admin -- activate jan@example.pl

# Nowy dział — bez zmiany kodu, builda i deployu
npm run admin -- section-add magazyn Magazyn Centralny
npm run admin -- sections michal@example.pl spedycja,magazyn   # kierownik od razu, choć dział jest pusty

# Nowy kierownik
npm run admin -- role michal@example.pl manager
npm run admin -- sections michal@example.pl spedycja,cns
# rola działa od razu, bez przelogowania (services/session.js)

# Zwolnienie pracownika: od następnego żądania nie ma dostępu
npm run admin -- deactivate jan@example.pl

# Wylogowanie ze wszystkich urządzeń bez zmiany hasła (zgubiony telefon)
npm run admin -- logout jan@example.pl

# Likwidacja działu
npm run admin -- section <email> <inny_slug>   # najpierw przenieś ludzi
npm run admin -- section-off stary_dzial       # historia i eksporty zostają nietknięte
```

## Baza danych

Aplikacja korzysta z **lokalnej bazy SQLite** (`better-sqlite3`) — jeden plik na dysku,
bez osobnego procesu serwera bazy. Schemat (tabele `Users`, `Times`, `Overtime`,
`Sections`, `ManagerSections`, `Projects`, `ProjectSections`, `TaskEntries`,
`ResumeTiles`, `Absences`, `LeaveAllowance`) tworzony jest automatycznie przy
pierwszym uruchomieniu.

- Domyślna ścieżka: `./data/punktualnik.sqlite` (katalog `data/` jest w `.gitignore`).
- Ścieżkę można nadpisać zmienną `SQLITE_PATH` (zob. `.env.local`).

### Wdrożenie na Mikrus

Produkcja stoi na **Mikrusie 2.1** (1 GB RAM, 10 GB dysku).

1. Ustaw `SQLITE_PATH` na trwałą ścieżkę poza katalogiem aplikacji,
   np. `/home/UŻYTKOWNIK/punktualnik-data/punktualnik.sqlite`,
   żeby baza przeżyła redeploy/rebuild.
2. `pm2 stop` → `npm run build` → `pm2 restart` → `pm2 save`.
   `npm ci` tylko wtedy, gdy zmienił się `package.json`/lock.
   Konfigurację procesu opisuje `ecosystem.config.js` — patrz [pm2](#pm2--konfiguracja-i-logi).
3. **Kontener nie ma swapu**, więc OOM ubija proces bez ostrzeżenia. Stąd `pm2 stop`
   przed buildem — żeby build nie konkurował o pamięć z działającą aplikacją.
   W 1 GB `next build` mieści się bez „amfetaminy” (ta była konieczna na Mikrusie 1.0
   z 384 MB). Awaryjnie: `NODE_OPTIONS=--max-old-space-size=768 npm run build`.
4. `better-sqlite3` to moduł natywny. Jeśli na serwerze nie ma gotowego prebuildu
   dla danej wersji Node, potrzebne będą `build-essential` i `python3`
   (`npm rebuild better-sqlite3`).
5. Backup = skopiowanie pliku `.sqlite` (najlepiej przy zatrzymanej aplikacji
   lub `sqlite3 baza.sqlite ".backup kopia.sqlite"`).

Nowe tabele powstają same przy pierwszym starcie — nie ma osobnego kroku
migracyjnego. Po zmianie ról pamiętaj, że **rola siedzi w JWT**: użytkownik musi
się wylogować i zalogować, żeby zobaczyć nowe pozycje w menu.

> **Uwaga przy wdrożeniu ze zmianą parametrów haseł** (sierpień 2026 i każde
> kolejne podniesienie iteracji — patrz [Hasła](#hasła)). Migracja schematu jest
> zgodna w obie strony: stary kod nowej kolumny nie zauważy. **Punkt bez powrotu
> przychodzi z pierwszym udanym logowaniem** — od tej chwili istnieją hasła
> policzone nowymi parametrami, których stary kod nie zweryfikuje. Dlatego przed
> `pm2 restart` zrób kopię (`sqlite3 "$SQLITE_PATH" ".backup kopia.sqlite"`), a po
> starcie sprawdź w logu wpis `[db] migracja: dodano Users.passwordParams`.
> Cofnięcie wersji po tym momencie wymaga albo odtworzenia kopii, albo
> `admin.js passwd` dla kont z `passwd-audit`.
>
> Migracja wykona się prawdopodobnie już przy `npm run build` — workery Next
> otwierają bazę (patrz komentarz przy `globalForDb` w `services/db.js`). To jest
> bezpieczne: `ALTER TABLE ADD COLUMN` nie przepisuje wierszy.

### pm2 — konfiguracja i logi

Proces opisuje `ecosystem.config.js` w katalogu aplikacji. **Pierwsze uruchomienie
po wdrożeniu tego pliku wymaga usunięcia starego wpisu**, inaczej pm2 zrobi drugi
proces obok istniejącego:

```bash
pm2 delete Punktualnik
pm2 start ecosystem.config.js
pm2 save
```

Potem wystarcza `pm2 restart Punktualnik`.

Konfiguracja pilnuje trzech rzeczy, których wcześniej nie było: znaczników czasu
w logach, jednej instancji (klaster oznaczałby kilka procesów piszących do tego
samego pliku SQLite — patrz niżej) i restartu przy 700 MB, żeby OOM-killer nie
ubił procesu bez śladu.

Logi rosną bez końca, a dysk ma 10 GB — **rotację włącz raz**:

```bash
pm2 install pm2-logrotate
pm2 set pm2-logrotate:max_size 10M
pm2 set pm2-logrotate:retain 14
```

### Test obciążeniowy

`scripts/loadtest.js` symuluje N równoległych przeglądarek chodzących po
najcięższych stronach i mierzy p50/p95/max czasu odpowiedzi. Bez zależności,
działa na uruchomionej aplikacji (dev lub produkcyjnej):

```bash
npm run build && npm run start          # w jednym terminalu
node scripts/loadtest.js --users 12     # w drugim
```

Domyślnie bije bez sesji, więc mierzy koszt SSR do momentu odmowy. Żeby zmierzyć
realne strony, podaj ciastko zalogowanej sesji (DevTools → Application → Cookies):

```bash
node scripts/loadtest.js --users 12 --cookie "next-auth.session-token=..."
```

Liczy się **max i p95**, nie średnia: przy jednym procesie z synchroniczną bazą
średnia potrafi wyglądać świetnie, podczas gdy co dwudziesty użytkownik czeka
kilka sekund. Wszystko powyżej sekundy warto zestawić z `/api/health`.

### Kiedy „aplikacja muli” — co sprawdzić

| Komenda | Czego szukać |
|---|---|
| `pm2 describe Punktualnik` | `restarts` (powinno stać w miejscu) i zużycie pamięci |
| `pm2 logs Punktualnik --lines 200 --nostream` | wpisy `[error]` i `[warn]` |
| `pm2 logs Punktualnik \| grep eventloop` | ostrzeżenia o zablokowanej pętli zdarzeń |
| `/api/health` w przeglądarce (po zalogowaniu jako kierownik) | `eventLoop.maxLagMs` i `db.probeMs` |

`eventLoop.maxLagMs` to najdłuższa chwila od startu procesu, w której serwer nie
odpowiadał **nikomu**. Kilkanaście milisekund to norma. Wartości rzędu sekund
znaczą, że coś synchronicznego blokuje wszystkich — a przy tej aplikacji
synchroniczne jest każde zapytanie do bazy (`better-sqlite3` nie ma innego trybu).

**Dlaczego to ma znaczenie:** 21.08.2026 aplikacja przestała odpowiadać przy
dwunastu jednoczesnych użytkownikach (Cloudflare 522), mimo że proces żył i pm2 nie
odnotował restartu. Przyczyną były dwa równoległe połączenia SQLite w jednym procesie
(Next 12 miał osobne runtime'y dla stron i dla API, a singleton połączenia był wyłączony
w produkcji) plus zapis wykonywany przy każdym wejściu na stronę. `better-sqlite3` jest
synchroniczne, więc kolizja o blokadę zapisu zamraża **cały** serwer — także żądania,
które niczego nie zapisują.

Zmierzone na gałęzi sprzed poprawki: cudza blokada trzymana 6 s wydłużyła każde
żądanie do 5,7 s. Po poprawce (jedno połączenie, `busy_timeout` 3 s, sprzątanie
z limitem 250 ms i bez rzucania wyjątkiem) ta sama blokada daje 0,4 s i wpis
`[warn] auto-domykanie pominięte` w logu.

## Zarządzanie użytkownikami (panel admina z CLI)

Aktywacja kont i nadawanie roli `editor` (wcześniej robione w UI Airtable)
odbywa się teraz skryptem CLI. Działa też bez logowania do aplikacji,
więc nadaje się do utworzenia pierwszego konta (bootstrap).

```bash
node scripts/admin.js pending                     # nieaktywni (do aktywacji)
node scripts/admin.js list                        # wszyscy
node scripts/admin.js activate   jan@example.pl   # aktywuj (po e-mailu lub id)
node scripts/admin.js deactivate 5                # zablokuj
node scripts/admin.js role       5 editor         # rola: user | editor | manager
node scripts/admin.js section    5 biedronka_ch22 # zmień sekcję (tylko istniejąca)
node scripts/admin.js passwd     jan@example.pl noweHaslo
node scripts/admin.js user-delete 5               # usuń konto (patrz: Usuwanie konta)

# alternatywnie przez npm (uwaga na `--`):
npm run admin -- pending
```

Na Mikrusie: zaloguj się po SSH, wejdź do katalogu aplikacji i uruchom jak wyżej.
Skrypt używa tej samej bazy co aplikacja (`SQLITE_PATH` / domyślnie `./data/punktualnik.sqlite`).
Typowy flow nowego pracownika: formularz `/users/register` → `pending` →
`activate` → (jeśli ma obsługiwać karty) `role <id> editor`.

**Formularz rejestracji wymaga zalogowania** — konto zakłada ktoś, kto już je ma
(kiosk nie, to konto współdzielone). Nie jest to samoobsługa z ulicy: `POST
/api/users` bez sesji odpowiada 401, bo inaczej dowolna osoba z internetu
wsypywałaby wiersze do tabeli `Users` i listy „do aktywacji”. Konto pierwsze
oraz konta zakładane hurtem robi się i tak z linii poleceń.

### Hasła

Hasła nie są przechowywane — w `Users` leżą wyłącznie `passwordHash`, `passwordSalt`
i `passwordParams`. Hash liczy **PBKDF2-HMAC-SHA512**, parametry siedzą w JEDNYM
pliku: `services/passwordParams.cjs`.

| Kolumna | Co zawiera |
|---|---|
| `passwordHash` | wynik PBKDF2, hex (przy bieżących parametrach 128 znaków) |
| `passwordSalt` | losowa sól, hex (bieżąco 32 znaki = 16 B), inna dla każdego zapisu hasła |
| `passwordParams` | czym policzono hash W TYM wierszu, np. `pbkdf2-sha512:210000:64` |

**Po co `passwordParams`.** Hash jest funkcją (hasło, sól, iteracje, długość,
algorytm), więc zmiana któregokolwiek parametru unieważnia wszystkie istniejące
hasła naraz. Zapisanie parametrów przy wierszu sprawia, że stare konta weryfikują
się po staremu, a przechodzą na nowe **same, przy pierwszym udanym logowaniu** —
to jedyny moment, w którym aplikacja widzi hasło jawne. Konta, które długo się nie
logują, zostają na starych parametrach bezterminowo; pokazuje je `passwd-audit`.

Wynika z tego reguła: **przy zmianie parametrów nie wolno nadpisać starej wartości
`LEGACY_PARAMS`** w `services/passwordParams.cjs` — jest zamrożona, bo opisuje
wiersze leżące w bazie, a nie ustawienie do strojenia.

**Kalibracja.** Liczba iteracji jest dobrana do maszyny, kryterium: jeden hash
**do 200 ms**. Zmierzone na Mikrusie 02.09.2026:

| iteracje | czas |
|---|---|
| 100 000 | 64 ms |
| 120 000 | **~110 ms — wartość używana** |
| 150 000 | 140 ms |
| 210 000 | 286 ms (zalecenie OWASP, nie mieści się na tym CPU) |

Koszt jednostkowy rośnie z długością liczenia (0,64 → 0,93 → 1,36 ms na 1000
iteracji), choć PBKDF2 jest liniowe — współdzielony vCPU jest dławiony tym
mocniej, im dłużej pracuje. Pomiar pojedynczego hasha na spokojnej maszynie
**zaniża** więc koszt przy porannym gwałcie logowań; przy podnoszeniu tej liczby
mierz pod obciążeniem (`scripts/loadtest.js`), nie w izolacji.

Powtórzenie pomiaru:

```bash
node -e 'const c=require("crypto");
  for (const n of [100000,150000,210000]) {
    const t=process.hrtime.bigint();
    c.pbkdf2Sync("test","0123456789abcdef",n,64,"sha512");
    console.log(n, Number(process.hrtime.bigint()-t)/1e6|0, "ms");
  }'
```

Wynik wpisać w komentarz przy `PBKDF2_ITERATIONS` w `services/passwordParams.cjs`
— razem z datą, żeby następna osoba nie zgadywała, skąd ta liczba. Podnosząc
iteracje, podnieś też `FAILURE_FLOOR_MS` w `services/authorizeUser.js`: podłoga
czasowa maskuje różnicę między nieznanym adresem a złym hasłem tylko dopóki jest
dłuższa niż jeden hash.

**Minimalna długość hasła to 10 znaków** — przy zakładaniu konta, przy zmianie
hasła i w `admin.js passwd`. Nie dotyczy haseł już istniejących: kto ma krótsze,
zaloguje się nim i będzie mógł je zmienić.

**Limit prób logowania** (`services/loginRateLimit.js`): 5 nieudanych prób na adres
e-mail i 30 na adres IP w oknie 15 minut, potem 15 minut blokady. Licznik siedzi
w pamięci procesu (pm2 chodzi w jednej instancji), więc restart go kasuje. Nieudane
próby nie zaśmiecają logu — wpis pojawia się dopiero, gdy limiter zadziała:

```bash
pm2 logs Punktualnik | grep '\[login\]'
```

Ile kluczy limiter trzyma i ile jest zablokowanych, pokazuje `/api/health` w polu
`login`. Adres e-mail nigdy nie trafia do logu — jest tam ośmioznakowy `emailTag`,
który pozwala skorelować próby bez zapisywania adresu.

### Usuwanie konta

`deactivate` tylko blokuje logowanie — konto zostaje w bazie i do niedawna nadal
wisiało w listach „wybierz pracownika”. Do usunięcia go na dobre służy
`user-delete`, jedyna komenda w `admin.js`, która kasuje dane.

```bash
npm run admin -- user-delete jan@example.pl                        # policz wpisy, nic nie ruszaj
npm run admin -- user-delete jan@example.pl --force                # usuń konto RAZEM z wpisami
npm run admin -- user-delete jan@example.pl --scal-z anna@example.pl  # przepnij wpisy i usuń duplikat
```

Bez flagi komenda jest raportem: wypisuje, ile wierszy konto ma w `Times`,
`TaskEntries`, `Absences`, `Overtime`, `LeaveAllowance` i `ManagerSections`, oraz ile
podpisów zostawiło pod **cudzymi** wpisami. Dopiero flaga coś zmienia — dlatego nie
ma pytania „na pewno?”, które przez SSH i tak byłoby uciążliwe.

- `--force` kasuje konto i wszystkie jego wpisy. Odwołania w cudzych wierszach
  (`Projects.createdBy`, `Absences.decidedBy`, `Times.editedBy` itd.) idą do `NULL`,
  ale kolumny `*ByName` **zostają** — inaczej z audytu zniknęłoby nazwisko osoby, która
  zatwierdziła cudzy wniosek, a to nie to samo co usunięcie jej konta.
- `--scal-z` przepina wpisy na inne konto i kasuje puste źródło. To właściwa droga przy
  duplikacie konta jednej osoby. Komenda odmawia, gdy oba konta mają biegnący timer
  (`TaskEntries` dopuszcza jeden na konto), i ostrzega, gdy pule urlopowe za ten sam rok
  się zsumują.

Przed każdym zapisem powstaje kopia bazy `data/backup-przed-usunieciem-<id>-<data>.sqlite`
(`VACUUM INTO`, więc spójna nawet przy działającej aplikacji) — przy `--force` to jedyna
droga powrotu. Odrzucone próby kopii nie zostawiają. Po operacji skrypt sprawdza, czy nie
przybyło osieroconych wierszy, i cofa całość, gdyby przybyło.

Sesja JWT usuniętego konta pozostaje ważna aż do wygaśnięcia. Przy koncie nieaktywnym to
bez znaczenia (i tak nie mogło się zalogować), ale kasując konto czynne, trzeba się z tym
liczyć.

## Sekcje (działy)

Sekcje są słownikiem w tabeli `Sections` i to ona rozstrzyga, jakie działy
istnieją. **Dodanie sekcji to jedna komenda — bez zmiany kodu, builda i deployu.**

```bash
npm run admin -- section-list                        # aktywne (--all: także wyłączone)
npm run admin -- section-add   magazyn Magazyn Centralny
npm run admin -- section-label magazyn Magazyn Główny
npm run admin -- section-off   magazyn               # zdejmij z rejestracji
npm run admin -- section-on    magazyn
```

Sekcja ma `slug` i `label`:

- **`slug`** (`magazyn`) to klucz techniczny — trafia do adresu strony kart
  `/time/magazyn` oraz do `Users.section`, `Times.section` i `ManagerSections.section`.
  Dozwolone są małe litery, cyfry, `-` i `_`. **Slug jest niezmienny**: jego zmiana
  oznaczałaby przepisanie historii w `Times` i unieważnienie linków.
- **`label`** (`Magazyn Główny`) to nazwa dla człowieka, widoczna w formularzu
  rejestracji. Ją można zmieniać dowolnie.

Sekcji się **nie kasuje**, tylko wyłącza (`section-off`): `Times` trzyma sekcję
historycznie, a przypisania kierowników mają dalej obowiązywać. Wyłączona sekcja
znika z formularza rejestracji i nie da się do niej przenieść pracownika,
ale dane i dostępy zostają nietknięte.

Kolejność jest teraz naturalna: najpierw `section-add`, potem można od razu
przypisać kierownika do jeszcze pustej sekcji, a pracownicy dochodzą później.

Nazwy są normalizowane do małych liter, więc `Spedycja` i `spedycja` to ta sama
sekcja. Sekcja spoza słownika jest odrzucana także przez `POST /api/users`
(publiczny endpoint rejestracji), nie tylko przez formularz.

Przy pierwszym uruchomieniu na istniejącej bazie sekcje są przenoszone
automatycznie z `Users.section` i `ManagerSections.section` — etykietą zostaje
sam slug, do poprawienia komendą `section-label`.

> Lokalizacje (`Users.location`) mają wciąż starą postać: lista jest zaszyta
> w `pages/users/register.js` i jej zmiana wymaga builda.

## Karty czasu

Odbicia z kiosku (tabela `Times`). Kafelek na tablicy sekcji ma dwa dotknięcia:
pierwsze zapisuje wejście, drugie wyjście. Między nimi wpis ma status
`workInProgress` i leci licznik.

### Co rozstrzyga serwer przy odbiciu

Z dotknięcia kafelka serwer bierze **wyłącznie intencję** — „wejście” albo
„wyjście”. Wszystko inne liczy sam (`services/punchCard.js`):

| Dana | Skąd się bierze |
|---|---|
| kogo dotyczy karta | z adresu (`/api/time/empty_<id>` albo id wiersza), zestawionego z zasięgiem konta |
| doba (`data`) | kotwica 3:00 liczona na serwerze, ta sama co na tablicy i w raportach |
| godzina wejścia i wyjścia | zegar serwera w strefie aplikacji (`APP_TZ`), nie zegar tabletu |
| `totalWorkTime`, `overTime` | `DifferenceTime` z tych godzin — ta sama funkcja, której używa korekta kierownika |
| imię, nazwisko, sekcja, lokalizacja | kopiowane z konta pracownika |

Cztery reguły, których pilnuje serwer:

- **kiosk odbija tylko swoją sekcję.** Zasięg liczy `services/scope.js`, więc
  żądanie o kartę pracownika spoza sekcji kończy się `403` i wpisem `[warn]
  [punchCard]` w logu;
- **jedna karta na osobę i dobę.** Drugie odbicie wejścia to `409` — wcześniej
  pilnował tego wyłącznie stan kafelka w przeglądarce, więc dwa szybkie
  dotknięcia potrafiły założyć dwa wiersze;
- **domknięcie jest idempotentne.** Powtórzone „wyjście” zwraca kartę bez zapisu,
  zamiast przesuwać godzinę wyjścia na „teraz”;
- **karty nie da się przenieść.** `PUT` dotyka wyłącznie godziny wyjścia, wymiaru
  i statusu; userID, sekcja i doba nie są zapisywalne z kiosku.

Zmiana godzin po fakcie należy do kierownika i ma osobną trasę oraz osobne
uprawnienie — [Korekta](#korekta--timezarzadzaj).

### Domykanie o 3:00

Drugiego dotknięcia często nie ma — ktoś wychodzi bocznym wyjściem, ktoś zapomina.
Taki wpis zostawał otwarty **na zawsze**: nie liczył się jako dniówka w żadnym
raporcie, a na ścianie wisiał z licznikiem lecącym trzecią dobę.

Na granicy doby roboczej (3:00) zadanie nocne domyka je same:

- **koniec = wejście + 8 h**, `totalWorkTime` = `08:00:00`, status `finishWork`;
- wpis dostaje flagę `autoClosed`, a kafelek i panel korekty pokazują znacznik
  **`auto`**.

Ta godzina jest **założona, nie zmierzona** — stąd znacznik i stąd mail
(zob. [Powiadomienia mailowe](#powiadomienia-mailowe)). Reguła jest inna niż przy
zadaniach, gdzie timer zamyka się na granicy doby: tam wpis mierzy czas przy
robocie i „do 3:00" jest najbliższą prawdą, jaką da się obronić, a tutaj karta
mówi o dniówce — a dniówka trwająca 19 godzin jest w eksporcie do kadr oczywistym
fałszem. Kafelek `auto` ma **paletę neutralną**, nie zieloną: zieleń w tym systemie
znaczy „przepracowane i pełne", czyli dokładnie to zdanie, którego tu nie wolno
postawić.

**Nie ma tu crona** — na Mikrusie go nie ma, a drugi proces przy tej samej bazie
SQLite to przyczyna awarii z 21.08.2026. Budzikiem jest `setInterval` wewnątrz
procesu Next (`services/scheduler.js`), a o tym, czy jest co robić, rozstrzyga
**zapadka w tabeli `JobRuns`**: trzyma dobę roboczą, dla której zadanie już poszło.

Budzik jest **jeden na wszystkie zadania okresowe** i tyka co minutę; zadania są
tanie, bo każde zaczyna od porównania własnej zapadki. Drugie takie samo
`setInterval` w drugim pliku byłoby drugim miejscem, w którym da się przeoczyć
guard na `globalThis`, pominięcie fazy builda albo `unref()`. Obok nocnego chodzi
[cotygodniowe przypomnienie o niedogodzinach](#nadgodziny) i
[pilnowanie pustych timerów](#pusty-timer--przypomnienia-i-zamknięcie-po-30-min).

| Sytuacja | Co się dzieje |
|---|---|
| Restart procesu o 3:05, po przebiegu | nic — zapadka trzyma dzisiejszą dobę |
| Restart o 2:59, przed przebiegiem | przebieg leci normalnie po 3:00 |
| Proces leżał całą noc, wstaje o 8:00 | **nadrabia** zaległy przebieg od razu przy starcie |
| Pierwsze uruchomienie na tej bazie | zapadka zakładana w ciszy, bez wysyłki — inaczej wdrożenie rozesłałoby lawinę maili o kartach otwartych od miesięcy |
| `next build` obok działającej aplikacji | budzik się nie instaluje (`NEXT_PHASE`), żeby maili nie wysłał proces, który za chwilę znika |

Domykanie nadrabia **wszystkie** zaległe doby (`<= dzień`), powiadomienia idą
**tylko** o tej, która właśnie się skończyła: mail o karcie sprzed trzech tygodni
nie ma już czego naprawić. Zadanie tygodniowe ma to odwrotnie i celowo —
przypomnienie o niedogodzinach po przestoju **nadrabia się**, bo saldo nadal jest
ujemne i wiadomość niczego nie straciła.

### Korekta — `/time/zarzadzaj`

Wyłącznie rola `manager`, w zasięgu z [Kto czyje dane widzi](#kto-czyje-dane-widzi).
Trzy operacje:

- **poprawa godzin** istniejącej karty — przelicza `totalWorkTime` tą samą funkcją,
  której używa kafelek (`utils/index.js`: `DifferenceTime`), i **zdejmuje flagę
  `autoClosed`**: korekta jest właśnie tym potwierdzeniem, o które prosił znacznik;
- **dopisanie karty** za dzień, w którym nikt nie odbił wejścia. Dzień, na który
  pracownik ma już kartę, jest odrzucany (`409`) — dwa wpisy na jedną dobę
  rozstrajają dopasowanie kafelka;
- **usunięcie** wpisu odbitego przez pomyłkę. Nieodwracalne: `Times` nie ma
  statusów ani miejsca na notatkę, więc ślad (kto, kiedy, czyja karta, powód)
  idzie do logu serwera z prefiksem `[manageTime]`.

Każda zmiana zostaje **podpisana** (`editedBy`, `editedByName`) i widać ją
w tabeli jako `popr.`. Okno „dziś i wczoraj", które wiąże pracownika w module
zadań, kierownika tu nie dotyczy — odpowiada za poprawność ewidencji, więc musi
sięgnąć także starszego błędu.

Ta sama strona **wydaje plik z czasami pracy** (`/api/report`) — przycisk stoi
w nagłówku i bierze dokładnie te trzy filtry, które są nad tabelą. Wcześniej
eksport miał własną zakładkę `/utils/eksport`; był to drugi formularz do tego
samego zapytania, więc zniknął. Plik nie ma limitu 500 wierszy, który przycina
tabelę na ekranie.

> Przycisk wisi na `canExportTimes`, a strona na `canEditTimes` — dwóch
> ŚWIADOMIE rozdzielonych predykatach z `services/roles.js`. Dziś oba znaczą
> „kierownik”; gdyby się rozjechały, przycisk zniknie zamiast zwracać 403.

Godziny wpisuje się jako `HH:MM`, a serwer sam przypina je do doby roboczej karty:
godzina wcześniejsza niż 3:00 należy do następnego dnia kalendarzowego, więc
zmianę nocną wpisuje się wprost jako `22:00 – 01:00` i wychodzą z niej trzy
godziny, a nie ujemne dwadzieścia jeden.

> Uprawnienie `canEditTimes` jest **osobne** od `canPunchCards`, choć obie
> prowadzą do tej samej tabeli. Kiosk stoi w miejscu publicznym i klika go byle
> kto stojący przed tabletem; przepisywanie cudzych dniówek sprzed miesiąca nie
> ma prawa być o jedno dotknięcie od odbicia karty.

## Nadgodziny

Osobny moduł rozliczania nadgodzin, niezależny od kart czasu pracy (tabela `Times`).

- `/nadgodziny` — każdy zalogowany: aktualne saldo, formularz zgłoszenia i pełna
  historia własnych wniosków. Rodzaje: *zostaję dłużej* i *praca poza godzinami*
  (dodają do salda) oraz *wcześniejsze wyjście* (odejmuje).
- `/nadgodziny/zarzadzaj` — wyłącznie rola `manager`: wnioski do rozpatrzenia
  (zatwierdź / odrzuć wraz z notatką), salda wszystkich aktywnych pracowników
  i historia z filtrami (pracownik, status, zakres dat). W pasku stacyjnym to
  zakładka **Nadgodziny** pozycji „Wnioski” — drugą jest panel urlopów.

Zasady:

- **Saldo liczy się wyłącznie z wniosków zatwierdzonych.** Oczekujące i odrzucone
  go nie zmieniają, a `Times.overTime` (flaga „tego dnia ≥ 8h") nie jest tu w ogóle
  używana — to dwie różne rzeczy.
- Datę wniosku można podać wstecz (zgłoszenie faktu) i w przód (planowane wyjście).
- Pracownik może anulować własny wniosek, dopóki ma status *Oczekuje*.
- **Kierownik może usunąć każdy wniosek ze swoich sekcji, w dowolnym statusie.**
  Wniosek nie znika z bazy — dostaje status *Cofnięty*, podpis („Cofnął: …”)
  i **obowiązkowy powód**. Saldo liczy wyłącznie wnioski zatwierdzone, więc po
  cofnięciu poprawia się samo. To narzędzie do odkręcania własnej pomyłki
  (zatwierdzone przez nieuwagę) i do sprzątania zgłoszeń wpisanych bez pokrycia.
- *Anulowany* i *Cofnięty* to dwie różne rzeczy: pierwsze robi pracownik przed
  decyzją, drugie kierownik — w każdej chwili. Jeden wspólny status znaczyłby, że
  po pół roku nie da się odróżnić „rozmyślił się” od „kierownik wycofał zgodę”.
- Rodzaje wniosków definiuje `services/overtimeKinds.js` — dodanie nowego rodzaju
  (wraz ze znakiem) wymaga zmiany tylko w tym pliku.

### Niedogodziny — przypomnienie w każdy wtorek

Saldo bywa ujemne i dotąd nikt się o tym nie dowiadywał, dopóki sam nie zajrzał
na `/nadgodziny`. W **każdy wtorek o 3:00** pracownik, którego saldo wynosi
**−4 h lub mniej**, dostaje mail z prośbą o wypisanie urlopu na pokrycie;
komplet kierowników jego sekcji dostaje kopię w `DW`.

Próg to jedna stała — `UNDERTIME_ALERT_MINUTES` w `services/weeklyUndertimeJob.js`
(w minutach, bo w minutach jest cała ewidencja). Listę adresatów składa
`services/getUndertimeUsers.js` tą samą regułą co panel kierownika: bez kont
nieaktywnych, bez konta kiosku, saldo wyłącznie z wniosków zatwierdzonych.

> **Wypisanie urlopu NIE podniesie salda samo.** Moduł urlopów i moduł nadgodzin
> są rozłączne — pula liczy dni, saldo liczy minuty i nic ich nie łączy. Kolejność
> jest taka: pracownik wypisuje urlop, kierownik go zatwierdza, a **potem
> pracownik zgłasza nadgodziny osobnym wnioskiem** na uzgodnioną liczbę godzin —
> który kierownik też musi zatwierdzić, bo saldo liczy wyłącznie wnioski
> zatwierdzone. Dopóki to nie przejdzie, przypomnienie wraca w każdy kolejny
> wtorek — i mail mówi o tym wprost, żeby pracownik, który zrobił swoje, nie
> uznał, że system się zaciął.

Zapadka jest tygodniowa: w `JobRuns` ląduje data ostatniego wtorku, więc jedno
porównanie rozstrzyga naraz „czy już poszło w tym tygodniu" i „czy jest co
nadrobić po przestoju". Nadrabianie jest tu **pożądane**, inaczej niż przy
[zadaniu nocnym](#domykanie-o-300). Pierwsze uruchomienie na nowej bazie zakłada
zapadkę w ciszy — pierwsze przypomnienia idą dopiero w najbliższy wtorek.

### Kto czyje dane widzi

Zasięg jest jawny i trzyma się w jednym miejscu — `services/scope.js`.
Każda trasa pokazująca cudze dane pyta właśnie tam.

| Rola | Widzi |
|---|---|
| `user` | wyłącznie siebie |
| `editor` | własną sekcję (karty czasu, eksport czasów) |
| `manager` | **tylko sekcje jawnie mu przypisane** w tabeli `ManagerSections` |

Przypisanie kierownika do sekcji jest niezależne od tego, w której sekcji sam
figuruje — kierownik z `dyrekcja` może obsługiwać `spedycja` i `cns`, a jedną
sekcję może obsługiwać kilka osób.

```bash
npm run admin -- sections michal@example.pl              # podgląd
npm run admin -- sections michal@example.pl spedycja,cns # ustaw
npm run admin -- sections michal@example.pl -            # wyczyść
```

**Kierownik bez przypisanych sekcji nie widzi nikogo** — to celowa wartość
domyślna, żeby nowe konto nie dostało wglądu w całą firmę przez przeoczenie.
Panel pokazuje wtedy komunikat z komendą do uruchomienia. Komenda odrzuca sekcje
spoza tabeli `Sections`, bo literówka po cichu odcięłaby kierownika od jego ludzi.
Sekcje wyłączone (`isActive = 0`) są dozwolone — kierownik musi widzieć historię
działu, który już nie przyjmuje nowych pracowników.

Zasięg obejmuje: panel nadgodzin, oba eksporty, `GET /api/time/[id]`,
stronę kart `/time/[sekcja]` oraz [korektę kart](#korekta--timezarzadzaj).
Ta ostatnia zawęża się po `Times.section`, czyli po sekcji Z DNIA ZAPISU — tą samą
regułą, którą składa listę, więc kierownik nigdy nie zobaczy w tabeli wiersza,
którego nie da się zapisać. Eksport czasów filtruje po `Times.section`,
czyli po sekcji z dnia zapisu — po zmianie zespołu stare dni zostają
u poprzedniego kierownika.

### Eksport

`/api/report/nadgodziny` — CSV albo XLSX (zob. [Formaty plików](#formaty-plików)).
Przyciski są na stronach: kierownik pobiera z panelu, pracownik własną historię
z `/nadgodziny`.

| Parametr | Znaczenie |
|---|---|
| `tryb=wnioski` (domyślnie) | lista wniosków |
| `tryb=salda` | zestawienie sald wszystkich aktywnych pracowników (tylko `manager`) |
| `userID`, `status`, `from`, `to` | filtry listy wniosków |
| `format=csv` (domyślnie) / `format=xlsx` | format pliku |

Bez roli `manager` parametr `userID` jest ignorowany — eksport zawsze zawęża się
do własnych wniosków. Wymiar jest w dwóch kolumnach: godziny dziesiętnie
z przecinkiem (`1,75` — do liczenia w arkuszu) oraz tekst `+1h 45min`.

### Powiadomienia na Google Chat

Każdy nowy wniosek jest wysyłany jako wiadomość na webhook przestrzeni Google Chat
(kto złożył, rodzaj, wymiar, data, powód i link do panelu kierownika).

```bash
# .env.local — plik jest w .gitignore i NIE trafia do repozytorium
GCHAT_WEBHOOK_URL=https://chat.googleapis.com/v1/spaces/XXXX/messages?key=...&token=...
```

- **URL webhooka jest sekretem** — kto go ma, może pisać na czacie. Nigdy nie
  commituj go ani nie wklejaj do kodu; na serwerze ustaw go w `.env.local`.
- Brak zmiennej = powiadomienia wyłączone, reszta aplikacji działa bez zmian.
- Wysyłka nie blokuje odpowiedzi dla pracownika i ma 5-sekundowy limit czasu:
  awaria albo niedostępność Google Chat **nie może** zablokować złożenia wniosku.
  Błędy lądują w logu serwera z prefiksem `[gchat]`.
- Link w powiadomieniu budowany jest z `NEXTAUTH_URL`, więc na produkcji ta
  zmienna musi wskazywać publiczny adres aplikacji.

### Powiadomienia mailowe

Drugi, **niezależny** kanał obok Google Chat. Czat trafia na wspólną przestrzeń,
którą trzeba mieć otwartą; mail jest imienny i czeka w skrzynce. Żaden nie
zastępuje drugiego.

Adresat domyślnie: **pracownik, którego sprawa dotyczy** (pole `To`) oraz
**komplet kierowników jego sekcji** (pole `Cc`) — wszyscy przypisani
w `ManagerSections`, a nie ten jeden, który kliknął. Zastępstwo w czasie urlopu
jest normalną sytuacją, a wiadomość wysłana do jednej osoby przepadłaby razem
z jej nieobecnością. Kierownik będący jednocześnie bohaterem sprawy dostaje
wiadomość raz, nie dwa. **Wyjątkiem są powiadomienia „do rozpatrzenia"** — te
idą wyłącznie do kierowników (niżej).

Dwanaście powiadomień w sześciu grupach:

**Do rozpatrzenia** — jedyne powiadomienia idące WYŁĄCZNIE do kierowników, w polu
`To`. Adresatem jest tu osoba, która ma coś zrobić, a pracownik przed sekundą sam
kliknął „złóż wniosek" i potwierdzenia nie potrzebuje.

| Kiedy | Treść |
|---|---|
| **Nowy wniosek urlopowy** | pracownik, rodzaj, termin, dni robocze, powód, link do panelu |
| **Nowy wniosek o nadgodziny / wcześniejsze wyjście** | pracownik, rodzaj, wymiar ze znakiem, data, powód, **saldo przed decyzją**, link do panelu |

To samo zdarzenie idzie równolegle na Google Chat i to jest **świadome
dublowanie**: czat trzeba mieć otwarty, mail dociera do kierownika, który akurat
go nie ogląda, i zostaje w skrzynce, dopóki ktoś się nim nie zajmie. Kanały wyłącza
się niezależnie (`GCHAT_WEBHOOK_URL` kontra `email_login`).

**Po decyzji** — `To` = pracownik, `Cc` = kierownicy sekcji.

| Kiedy | Treść |
|---|---|
| **Zatwierdzony urlop** | rodzaj, termin, dni robocze, kto zatwierdził **i przypomnienie o obowiązku wypisania urlopu w systemie Comarch** — a przy oddaniu krwi zamiast niego prośba o [zaświadczenie do kadr](#rodzaje) |
| **Zatwierdzone nadgodziny / wcześniejsze wyjście** | rodzaj, wymiar ze znakiem, data, kto zatwierdził, saldo po tej decyzji |

Wyłącznie przy **zatwierdzeniu**. Odrzucenie, anulowanie przez pracownika
i cofnięcie przez kierownika zostają poza tym kanałem.

**Zadanie nocne** — `To` = pracownik, `Cc` = kierownicy sekcji.

| Kiedy | Treść |
|---|---|
| **Brak odbicia wyjścia** — karta domknięta o 3:00 | dzień, godzina wejścia, wpisana godzina wyjścia z zaznaczeniem, że jest ZAŁOŻONA, link do korekty |
| **Niezakończone zadanie** — timer domknięty o 3:00 | projekt, opis, start, wymiar po domknięciu, link do `/zadania` |

**Pusty timer** — `To` = pracownik, `Cc` = kierownicy sekcji.

| Kiedy | Treść |
|---|---|
| **Timer bez opisu i projektu** — 20 min od startu | dzień, godzina startu, godzina, o której wpis zostanie zamknięty, i co się z nim stanie — zob. [Pusty timer](#pusty-timer--przypomnienia-i-zamknięcie-po-30-min) |

**Zadanie tygodniowe** — `To` = pracownik, `Cc` = kierownicy sekcji.

| Kiedy | Treść |
|---|---|
| **Niedogodziny** — w każdy wtorek 3:00, gdy saldo ≤ −4 h | aktualne saldo, prośba o wypisanie urlopu na pokrycie i informacja, że saldo podnosi dopiero osobny wniosek nadgodzinowy — zob. [Niedogodziny](#niedogodziny--przypomnienie-w-każdy-wtorek) |

Jedyne powiadomienie, którego nie wywołuje żadne zdarzenie: nikt niczego nie
kliknął, po prostu minął wtorek. Dlatego wiadomość musi sama powiedzieć, dlaczego
przyszła i co zrobić, żeby nie przyszła znowu.

**Kierownik zmienił cudzą ewidencję** — `To` = pracownik, `Cc` = kierownicy sekcji.

Wspólny mianownik: pracownik nie klikał, nie składał wniosku i **bez maila nie ma
jak się o tym dowiedzieć**. Dotąd jedynym śladem był podpis w tabeli, do której
musiałby sam zajrzeć, albo wpis w logu serwera, którego nie widzi w ogóle.

| Kiedy | Treść |
|---|---|
| **Nieobecność wpisana przez kierownika** (L4, urlop na żądanie, urlop zgłoszony telefonicznie) | rodzaj, termin, dni robocze, kto wpisał, adnotacja że wpis jest już zatwierdzony w Punktualniku **i przypomnienie o obowiązku wypisania urlopu w systemie Comarch** — przy oddaniu krwi zamiast niego prośba o [zaświadczenie do kadr](#rodzaje), przy L4 bez przypomnienia |
| **Zmiana puli urlopowej** | rok, zmiana ze znakiem (bywa ujemna — to korekta), kto wpisał, uwagi |
| **Karta czasu: dopisana / poprawiona / usunięta** | dzień, godziny, przy korekcie **„było → jest"**, kto i co zrobił |
| **Wpis zadania: poprawiony / usunięty cudzy** | dzień, projekt, opis, godziny, wymiar, kto, powód usunięcia |

Kierownik, który zmianę wykonał, dostaje własną kopię w `Cc` i tak ma zostać:
przy dwóch osobach obsługujących sekcję to jedyny sposób, żeby druga wiedziała,
co zrobiła pierwsza. Wpisy robione **na własnym koncie** nie wysyłają nic —
nie ma kogo zawiadamiać.

> Każda korekta to osobna wiadomość. Kierownik poprawiający dziesięć kart pod rząd
> wyśle dziesięć maili — świadomie, bo każda z nich dotyczy innego pracownika
> i innego dnia.

```bash
# .env.local — plik jest w .gitignore i NIE trafia do repozytorium
email_login=anetka@opss.pl
email_password=…
# poniższe mają wartości domyślne zgodne z instrukcją OVH i można je pominąć
SMTP_HOST=ssl0.ovh.net          # alternatywnie smtp.mail.ovh.net
SMTP_PORT=465                   # SSL/TLS od pierwszego bajtu, bez STARTTLS
EMAIL_FROM=Punktualnik <anetka@opss.pl>
```

- **Brak `email_login` lub `email_password` = powiadomienia wyłączone**, reszta
  aplikacji działa bez zmian. Ta sama zasada co przy webhooku czatu.
- Wysyłka z tras wniosków **nie blokuje odpowiedzi** dla kierownika: decyzja jest
  już w bazie, a niedostępna skrzynka nie ma prawa jej spowolnić. Błędy lądują
  w logu z prefiksem `[mail]`; adresów w logu nie ma.
- OVH odrzuca kopertę z adresem nadawcy innym niż zalogowany — `EMAIL_FROM` musi
  wskazywać tę samą skrzynkę co `email_login`.
- Link w treści budowany jest z `NEXTAUTH_URL`, więc na produkcji ta zmienna musi
  wskazywać publiczny adres aplikacji.

**Zanim uznasz, że to nie działa**, sprawdź sam transport, w oderwaniu od aplikacji:

```bash
npm run mail:test -- adres@example.pl
```

Skrypt najpierw robi `verify()` (samo połączenie i logowanie, bez wysyłki), potem
wysyła jedną wiadomość. To rozdziela dwa zupełnie różne powody, dla których mail
nie dochodzi: złe hasło albo port (widać tutaj) od błędu w logice wysyłki
(widać dopiero w aplikacji).

> **DNS.** Domena jest w OVH, ale rekordami zarządza Cloudflare. Poczta wychodząca
> z serwerów OVH potrzebuje rekordu SPF, który je dopuszcza
> (`v=spf1 include:mx.ovh.com ~all`), i najlepiej włączonego DKIM-a w panelu OVH.
> Bez tego kod jest poprawny, a wiadomości i tak lądują w spamie. Po pierwszej
> udanej wysyłce zajrzyj w źródło dostarczonej wiadomości: nagłówek
> `Authentication-Results` mówi wprost, czy SPF i DKIM przeszły.

Nadanie uprawnień kierownika:

```bash
npm run admin -- role michal@example.pl manager
```

Rola jest zapisana w tokenie JWT, więc **po jej zmianie trzeba się wylogować
i zalogować ponownie**, żeby zaczęła obowiązywać.

## Urlopy i nieobecności

Drugi obieg akceptacji obok nadgodzin, na tej samej zasadzie: pracownik składa
wniosek, kierownik go zatwierdza albo odrzuca, a zatwierdzone wnioski schodzą
z puli dni. Różnica jest jedna, ale istotna — wniosek dotyczy **zakresu dni**,
nie pojedynczego dnia, więc jego wymiar trzeba policzyć.

**Pracownik** — `/urlopy`: pula na bieżący rok (przydzielone / wykorzystane /
pozostało), formularz wniosku i historia z możliwością anulowania, dopóki wniosek
czeka na decyzję. Obok bieżącej puli stoją płyty urlopu
zaległego (dopóki coś z niego zostało) i przyszłego roku (gdy są w nim dni albo wnioski).

**Kierownik** ma dwa ekrany, oba z własną pozycją w pasku stacyjnym.
`/urlopy/zarzadzaj` to **obieg wniosków** (w pasku: „Wnioski”, zakładka
**Urlopy**): na wierzchu wnioski do rozpatrzenia i historia z filtrami, a dwa
rzadziej używane formularze — wpis nieobecności za pracownika i przydział dni
z puli — rozwijają się przyciskami w nagłówku strony.
`/urlopy/stan` to **dzień zespołu** (w pasku: „Dziś”, niżej). Oba widzą
wyłącznie swoje sekcje (`ManagerSections`, jak przy nadgodzinach).

**Zatwierdzony urlop da się cofnąć** — i to jest najczęstszy przypadek użycia:
pracownik rezygnuje, a sam już nic nie zrobi, bo anulowanie działa tylko na
wniosku oczekującym. Kierownik usuwa nieobecność z historii, podając
**obowiązkowy powód**; wniosek zostaje w bazie ze statusem *Cofnięty* i podpisem.
Konsekwencje odkręcają się same: dni wracają do puli, kafelek nieobecności znika
z kiosku i sprzed nazwiska w „Teraz w toku”, a ten sam termin da się zgłosić
ponownie (kontrola nakładania patrzy tylko na *Oczekuje* i *Zatwierdzony*).

### Dzień zespołu

`/urlopy/stan`, wyłącznie `manager`. Jedyny ekran, który zestawia **trzy osie
ewidencji naraz**: karty czasu (`Times` — kto był i o której), nieobecności
(`Absences` — kogo nie ma) i zgody na zmianę godzin (`Overtime` — kto wychodzi
wcześniej albo zostaje dłużej). Czwarta, `TaskEntries`, wchodzi informacyjnie
i tylko dla dnia dzisiejszego.

Powstał z tego, że poranne pytanie „jak dziś stoi zespół” wymagało czterech
ekranów: tablicy kafelków, panelu nieobecności, panelu nadgodzin i raportu
zadań — a odpowiedzi trzeba było zestawić w głowie.

Zawartość, w kolejności czytania: **kafle liczbowe**, **oś czasu**, **tabela
zespołu** (na telefonie karty) i **wnioski do rozpatrzenia**. Kafle rozdzielają
*Nieobecności planowane* (zgłoszone i zatwierdzone) od *Bez karty* (brak karty
bez wyjaśnienia) — dwa kafle znaczące „nie ma go” rozdziela
USPRAWIEDLIWIENIE, nie sama liczba. Dzień wybiera się
strzałkami, skrótami *Wczoraj / Dziś / Jutro* albo polem daty; siedzi w adresie
(`?dzien=RRRR-MM-DD`), więc widok da się zalinkować. „Dziś” **zdejmuje**
parametr, bo link wysłany komuś jutro miałby inaczej pokazywać wczoraj.

#### Planowane wyjście jest PROGNOZĄ, nie planem

**Aplikacja nie ma grafiku pracy.** Nie istnieje tabela zmian, nie ma pola
„o której ma zaczynać”, nie ma wymiaru etatu. Godzina wejścia bierze się
z odbicia karty, a godzina wyjścia jest z niej wyliczana:

```
planowane wyjście = wejście + 8 h + „zostaję dłużej” − „wcześniejsze wyjście”
```

Liczą się wyłącznie wnioski **zatwierdzone** i wyłącznie z tego dnia. Ósemka to
`WORKDAY_HOURS` z `utils/index.js` — ta sama liczba, którą kafelek kiosku
podstawia przy odbiciu wejścia i którą zadanie nocne wpisuje przy domykaniu.

Trzy rzeczy, które łatwo pomylić:

- **`extra_work` nie przesuwa wyjścia.** „Praca poza godzinami (np. wieczorem
  w domu)” dodaje do salda, ale nie wydłuża obecności w firmie. Przesuwają
  tylko `stay_longer` i `early_leave`.
- **Niedogodziny to nie wcześniejsze wyjście.** Wcześniejsze wyjście jest
  wnioskiem na konkretny dzień i przesuwa godzinę; niedogodziny to ujemne
  SALDO wszystkich zatwierdzonych wniosków, bez własnej daty. Saldo pojawia
  się na tym ekranie tylko jako drobny chip przy nazwisku, i tylko na minusie.
- **Prognoza jest oznaczona gwiazdką**, jak karta domknięta nocą znacznikiem
  `auto`. Karta zamknięta ma godzinę faktyczną i gwiazdki nie ma.

Widok świadomie **nie** bierze zapisanego `Times.endTime` karty otwartej, choć
tam już stoi „wejście + 8 h”: `components/card.js` wpisuje je przy odbiciu
bez zgód, więc dla kogoś z podpisaną zgodą kłamałoby o godzinę. Wzór jest
jeden dla tego ekranu i dla kafelka kiosku — `plannedExit` w `utils/index.js`
(zob. [Kiosk](#kiosk)).

#### Stany

| Stan | Kiedy | Kolor |
|---|---|---|
| **W pracy** | karta otwarta, dzień dzisiejszy | bursztyn — jedyne uprawnione użycie na tym ekranie |
| **Po pracy** | karta zamknięta | zieleń przy pełnej dniówce ZMIERZONEJ, czerwień przy niepełnej, neutralny przy domkniętej nocą |
| **Karta otwarta** | karta otwarta, ale dzień już się skończył | neutralny |
| **Nieobecność** | zatwierdzona nieobecność, bez karty | neutralny, ze skrótem rodzaju |
| **Wniosek** | nieobecność czeka na decyzję | akcent |
| **Bez karty** | nic z powyższych | neutralny do 9:00, potem czerwony |
| **W planie** | tylko dzień przyszły, bez zgłoszonej nieobecności | neutralny |

**O stanie karty rozstrzyga najpierw to, czy jest OTWARTA, a dopiero potem
nieobecność.** Zatwierdzony urlop nie zmienia stanu karty — zmienia tylko to,
co stoi pod chipem. Pracownik, który miał urlop, a przyszedł i odbił wejście
oraz wyjście, ma stan **Po pracy** i podpis „Urlop do …”; że pracował wbrew
urlopowi, mówi właśnie ten podpis. Stan bursztynowy dostaje wyłącznie ten,
kto ma urlop i **w tej chwili** pracuje, czyli ma kartę wciąż otwartą.

**„Teraz” wymaga też, żeby oglądany dzień był dzisiejszy.** Kartę zapomnianą
wczoraj zadanie nocne domyka o 3:00, więc między końcem doby a tą godziną
istnieje wiersz z kartą otwartą w dniu, który się skończył. Nie jest to „pracuje”
— to „nikt nie zamknął karty”, kolumna „Czas” pokazuje wtedy zero (nikt tego
czasu nie zmierzył), a licznik nie tyka. Rozstrzyga o tym jedna flaga `live`
z `services/dayBoard.js`, czytana przez chip stanu, kropkę na żywo, licznik
i belkę na osi; widok nie zgaduje tego z nazwy stanu.

Karta z flagą `autoClosed` **nigdy nie dostaje zieleni**, choć ma równe osiem
godzin: ta ósemka jest założona, nie zmierzona, a zieleń w tym systemie znaczy
„przepracowane i pełne”. Nie dostaje też czerwieni — o tej karcie nie wiadomo
nic poza tym, że nikt jej nie zamknął, więc „za krótko” byłoby równie
nieuprawnione jak „pełna”. Neutralny szary należy wyłącznie do niej; dniówka
NIEPEŁNA jest czerwona, bo jest jedyną z trzech, która wymaga rozmowy
z pracownikiem.

Etykiety są bezosobowe („Po pracy”, nie „Zakończył”) — rodzaj gramatyczny
pracownika nie jest aplikacji znany i nie ma się w nim zgadywać.

Chip **„po planowanym wyjściu”** przy karcie wciąż otwartej to prawie zawsze
zapomniane drugie dotknięcie kafelka. Zadanie nocne złapie je dopiero o 3:00,
więc ten ekran jest jedynym miejscem, gdzie da się zareagować tego samego dnia.

#### Co pokazuje oś czasu

Belka na osobę, od wejścia do wyjścia, z **godzinami wypisanymi na niej**
(w belce, gdy się mieszczą, obok — gdy dzień był krótki). Kolor belki to ten
sam podział, co chip stanu w tabeli: bursztyn „w pracy”, zieleń „pełna
dniówka”, czerwień „dniówka niepełna”, szarość „domknięta nocą”.

Do tego pasmo nieobecności na całą szerokość okna, włosowa kreska planowanego
wyjścia i pionowa linia „teraz”.

**Wcześniejsze wyjście przesuwa kreskę, a nie belkę.** Zatwierdzona godzina
w dół (np. wyjście o 14:00 zamiast 15:30) zmienia planowane wyjście — czyli
kreskę na osi i kolumnę „Wyjście”. Belka pokazuje obecność FAKTYCZNĄ: jeśli
pracownik wyjdzie o 14:00 i odbije kartę, skończy się o 14:00 sama; jeśli
zostanie do 15:30, pojedzie do 15:30 i **wystanie za kreskę**, bo tak było.
Kolumna „Czas” też nie jest skracana — karta mierzy obecność, a godzinę
„oddaną” rozlicza saldo nadgodzin, osobną osią. Belka wystająca za kreskę na
karcie WCIĄŻ OTWARTEJ to inna sytuacja i ma własny sygnał: godzina wyjścia
robi się bursztynowa i pogrubiona (zapomniane drugie dotknięcie kafelka).

**Zgoda jest na osi osobnym odcinkiem.** Blado-zielony odcinek w przerywanej
ramce („wcześniejsze wyjście”) ma długość CAŁEJ zatwierdzonej zgody, bo tyle
zeszło z salda. Przy karcie otwartej stoi za kreską planowanego wyjścia, więc
od chwili zatwierdzenia widać, czemu kreska jest wcześniej. Leży pod belką:
kto mimo zgody pracuje dłużej, ma biegnącą belkę wchodzącą na odcinek. Po
zamknięciu karty odcinek przesuwa się za belkę faktycznej obecności. Kolor belki i chipu liczy się z sumy: dniówka jest pełna, gdy
`przepracowane + zatwierdzone wcześniejsze wyjście ≥ 8 h` (`full`
w `services/dayBoard.js`). Karta 08:04–13:16 z trzema godzinami zgody jest więc
zielona, a z dwiema zostaje czerwona, z bladym odcinkiem obok. Karty domkniętej
nocą to nie dotyczy: jej ósemka jest założona, więc nie dostaje ani odcinka,
ani koloru.

#### Zadania na osi (opcjonalnie)

Checkbox **„Pokaż zadania na osi”** nad osią dokłada pod każdą belką niski
**tor zadań**: wpisy z `TaskEntries` tego dnia jako odcinki od–do w kolorze
projektu (wpis bez projektu — przerywany kontur). Po najechaniu myszą albo
fokusie z klawiatury dymek pokazuje projekt, klienta, opis, godziny, czas
trwania i dopiski „domknięty automatycznie” / „poprawił”. Puste miejsce
w torze pod belką to czas obecności bez zaraportowanego zadania.

**Kolory projektów idą do osobnego toru, a nie na belkę.** Paleta projektów
ma `amber`, `emerald` i `rose` — dokładnie te odcienie, którymi belka mówi
„w pracy”, „pełna dniówka” i „niepełna”. Zadanie projektu `rose` pomalowane na
belce czytałoby się jak niepełna dniówka. Kolor nie identyfikuje też projektu
jednoznacznie (siedem odcieni na dowolnie wiele projektów), dlatego nazwy
podaje legenda pod osią, a szczegóły dymek.

Dane idą **osobnym endpointem** `/api/entries/day?dzien=` (bramka
`canSeeTeamTasks`, zasięg po `Users.section` jak cały ekran), pytanym tylko przy
włączonym checkboksie — wyłączony nie kosztuje serwera ani jednego zapytania.
Wybór jest pamiętany per przeglądarka (`localStorage`). Serwis
(`services/dayTasks.js`) wyłącznie czyta: timer zapomniany wczoraj NIE jest
tu domykany, tylko rysowany tak, jak będzie wyglądał po domknięciu (do 3:00,
półprzezroczysty). Wpis sprzed wejścia (np. praca z domu) rozszerza okno osi,
żeby nie został ucięty.

#### Dzień przyszły i dzień miniony

Dzień przyszły liczy się inaczej i wygląda inaczej, bo o jutrze wiadomo tylko
tyle, kto nie ma zgłoszonej nieobecności. Kolumny godzin i oś czasu znikają
razem z nagłówkami (kolumna bez treści nie ma stać pusta), a kafle liczą
*W planie / Nieobecności / Wnioski* zamiast obecności. Chip „bez karty” tam nie
występuje — byłby zarzutem postawionym całemu zespołowi o dniu, w którym karty
nie dało się jeszcze odbić.

Dla wczoraj i jutra **polling jest wyłączony**: przeszłość się nie zmienia,
a przyszłość nie ma „teraz”. Dziś odświeża się co `LIVE_POLL_MS` (45 s,
`utils/live.js`) — tym samym cyklem co tablica kiosku i „Teraz w toku”.

#### Szerokości kolumn

Tabela ma **układ stały** (`table-fixed`) z jawnymi szerokościami w `<colgroup>`,
a nie automatyczny. W automatycznym szerokości ustawiała treść: podpis
nieobecności („wniosek: Urlop do 2026-09-17”) rozpychał kolumnę STAN na ćwierć
tabeli, a nadwyżkę przeglądarka rozkładała równo na wszystkie kolumny — stąd rów
między STAN i WEJŚCIEM. Klasy `w-*` na komórkach tego nie naprawiają: przy
`w-full` na jednej z nich reszta i tak schodzi do szerokości treści.

Ostatnia kolumna **nie ma zadanej szerokości i dlatego bierze całą resztę** —
to „Teraz robi”, a w dniach bez niej pusty zbiornik na nadwyżkę. Zbiornik musi
być, bo inaczej nadwyżka rozkłada się proporcjonalnie na pozostałe kolumny
i rów wraca, tylko dla wczoraj i jutra. Zwężenie samej tabeli nie jest
wyjściem: linie wierszy urywają się wtedy w połowie płyty.

Skutek uboczny, który był potrzebny: `truncate` na opisie zadania zaczęło
działać. Bez zadanej szerokości kolumny nie miało czego przycinać i długi opis
rozpychał tabelę.

#### Bez kolumny „Uwagi”

Pierwsza wersja miała siódmą kolumnę z rządkiem chipów wersalikami (`auto`,
`popr.`, `wcześniej o 1h 30min`, `saldo −5h`, `karta mimo nieobecności`).
Przy trzech chipach w wierszu przestawała się czytać, a ekran, który ma dawać
odpowiedź jednym spojrzeniem, kazał czytać siedem wielkich napisów obok każdego
nazwiska. Kolumna zniknęła, a jej treść wróciła tam, o czym mówi:

| Co | Gdzie teraz |
|---|---|
| znaczniki karty (`auto`, `popr.`) | drobnym tekstem przy godzinie wyjścia |
| wyprowadzenie godziny (`wejście + 8 h ± wnioski`) | dymek godziny wyjścia |
| karta otwarta po planowanym wyjściu | sama godzina robi się bursztynowa i pogrubiona |
| ujemne saldo nadgodzin | dymek przy nazwisku |
| „karta mimo nieobecności”, „wniosek oczekuje” | nigdzie — mówi o nich już chip stanu i podpis nieobecności pod nim |

Dwa ostatnie nie są stratą: wiersz z chipem **W pracy** i podpisem
*Urlop do 2026-09-17* pod nim mówi „ma urlop, a jednak odbił kartę” bez
trzeciego napisu o tym samym.

#### Wnioski do rozpatrzenia

Na dole ekranu urlopy i nadgodziny w **jednej** liście, najdłużej czekające na
górze (po `createdAt` — data nieobecności stawiałaby na górze wnioski złożone
dziś na daleki termin). Kierownik nie myśli kategoriami tabel: rano ma do
rozstrzygnięcia „cztery rzeczy”, a nie „dwa urlopy w jednym panelu i dwie
nadgodziny w drugim”.

Przyciski wołają **istniejące** endpointy (`PUT /api/absences/[id]`,
`PUT /api/overtime/[id]`), więc zasięg sekcyjny, blokada przy równoległej
decyzji i maile są te same co w panelach modułów. Ostrzeżenie „po zatwierdzeniu
zostanie −3 dni” też — i przycisk nadal działa, bo zgoda na poczet przyszłego
przydziału jest decyzją kierownika.

Pola notatki, cofania wniosku i przydziału dni tu **nie ma**: to praca przy
biurku, nie spojrzenie z rana. Prowadzi do nich link „Rozpatrz szczegółowo”,
zawężony do pracownika.

Lista **nie zależy od wybranego dnia** — wniosek czeka na decyzję niezależnie
od tego, na który dzień go złożono.

#### Wydajność

Ekran składa **pięć zapytań** na jedno żądanie (skład zespołu, karty,
nieobecności, zgody, biegnące timery) i odpytuje sam siebie z każdej otwartej
karty kierownika, więc jest po raporcie zadań drugim kandydatem na zamrożenie
pętli zdarzeń. Stąd trzy reguły w `services/dayBoard.js`:

- **zero zapisów w ścieżce odczytu** — żadnego domykania „przy okazji”;
  to jest dokładnie przyczyna awarii z 21.08.2026;
- wszystkie odczyty w jednej transakcji, żeby ktoś nie zniknął z dwóch list
  naraz, odbijając kartę między zapytaniami;
- statementy w cache’u po LICZBIE sekcji, a pusty zasięg zwraca pustkę bez
  odpytania bazy.

Karty dopasowujemy przez `substr(data, 1, 10) = @day`, a **nie** dosłownym
porównaniem pełnego ISO, którym posługuje się `services/getSectionTime.js`.
Tamto działa tylko dla „dziś” i tylko przy stałym offsecie; ten ekran pyta
o dowolną datę, także o dzień po zmianie czasu. Jest pod to indeks
`idx_times_datepart`, założony dokładnie w tym celu.

Data z adresu przechodzi przez `isIsoDate` z `utils/index.js`, nie przez samo
`/^\d{4}-\d{2}-\d{2}$/`: tamto wyrażenie przepuszcza `2026-13-99`
i `2026-02-30`, a tutaj data jest treścią ekranu, nie jednym z filtrów.

### Rodzaje

| Rodzaj | Zdejmuje dni z puli | Zgłasza pracownik |
|---|---|---|
| Urlop wypoczynkowy | tak | tak |
| Urlop na żądanie | tak | nie — wpisuje kierownik |
| Zwolnienie lekarskie (L4) | **nie** | nie — wpisuje kierownik |
| Urlop bezpłatny | nie | tak |
| Opieka | nie | tak |
| Urlop okolicznościowy | nie | tak |
| Oddanie krwi | nie | tak |

Oddanie krwi **nie jest urlopem** i puli wypoczynkowej nie rusza — dzień oddania
przysługuje niezależnie od niej. Pracownik zgłasza je sam, jak urlop
okolicznościowy: termin zna z wyprzedzeniem.

**Zgoda w Punktualniku to jednak dopiero połowa sprawy.** Zaświadczenie ze stacji
krwiodawstwa trzeba donieść do **działu kadr** i to jak najszybciej — bez niego
nieobecność nie zostanie rozliczona. Mail przypomina o tym wprost, obojętne, czy
wpis założył pracownik, czy kierownik; przy oddaniu krwi to zdanie **zastępuje**
przypomnienie o Comarchu, bo rozliczają je kadry na podstawie zaświadczenia.
Wiedza „ten rodzaj wymaga dokumentu" siedzi w jednej fladze `requiresCertificate`
w `services/absenceKinds.js`. L4 tej flagi **nie ma** i to jest celowe: zwolnienie
wpisuje kierownik już po otrzymaniu dokumentu, więc nie ma o co prosić.

Rodzaje, których pracownik nie zgłasza sam, wpisuje kierownik po fakcie —
telefon rano albo zwolnienie na biurku. **Taki wpis zapisuje się od razu jako
zatwierdzony**: nie ma czego akceptować, skoro zakłada go osoba, która i tak by
go akceptowała. W historii widać wtedy „Wpisał: …”.

Słownik siedzi w `services/absenceKinds.js` i to jedyne miejsce, gdzie żyje
wiedza „czy rodzaj rusza pulę” — SQL sald składa z niego warunek sam.

### Ile dni schodzi z puli

Liczą się **dni robocze**: bez sobót, niedziel i świąt ustawowo wolnych. Wniosek
piątek–poniedziałek kosztuje dwa dni, nie cztery. Formularz pokazuje wymiar
jeszcze przed wysłaniem, tą samą funkcją, którą serwer liczy przy zapisie
(`services/workingDays.js`).

Świąt nie ma na liście wpisanej ręcznie — część z nich jest ruchoma, więc
Wielkanoc liczy algorytm, a Poniedziałek Wielkanocny, Zielone Świątki i Boże
Ciało wynikają z niej przesunięciem. Lista wpisana z palca zestarzałaby się po
cichu i pierwszy źle policzony urlop zauważyłby dopiero ktoś, komu zniknął dzień.

### Pula dni

Pula rozlicza się **na rok kalendarzowy** i powstaje z przydziałów dopisywanych
przez kierownika. Przydziału się nie nadpisuje — dokłada się kolejny:

```
26 dni  — wymiar podstawowy
-2 dni  — korekta po zmianie wymiaru etatu
```

Dzięki temu po roku widać, skąd wzięła się liczba, a nie tylko jaka jest.
Liczba ujemna to jedyny sposób na pomniejszenie puli i jest dozwolona.

**Najpierw schodzą stare dni.** Urlop zużywa najstarszą pulę, w której coś zostało,
a dopiero potem pulę roku, w którym wypada. Kto ma 5 dni z 2026 i bierze 2 dni
w styczniu 2027, zostaje z 3 dniami z 2026 i nienaruszoną pulą 2027. Liczy to
`services/leavePool.js` przy każdym odczycie, więc cofnięcie urlopu samo oddaje dni
(test: `node --test scripts/urlopy-test.mjs`). Zaległych dni **nie dopisuje się** do
nowego roku — policzyłyby się podwójnie. Pula na minusie nie obciąża następnych lat.
Aplikacja nie pilnuje terminu 30 września ani przedawnienia zaległego urlopu.

**Saldo może zejść poniżej zera.** Przy zatwierdzaniu kierownik widzi ostrzeżenie
„po zatwierdzeniu zostanie −3 dni”, ale przycisk działa: zgoda na urlop na poczet
przyszłego przydziału jest jego decyzją, nie pomyłką systemu.

### Reguły, których pilnuje serwer

| Reguła | Zachowanie |
|---|---|
| Wniosek nie przechodzi przez koniec roku | `422 year_boundary` — podziel na dwa wnioski |
| Zakres bez dnia roboczego (sam weekend, samo święto) | `422 no_working_days` |
| Nieobecności jednej osoby nie mogą na siebie nachodzić | `422 overlap` (liczą się `pending` i `approved`) |
| Rodzaj spoza listy pracownika, zgłoszony przez pracownika | `403 kind_not_self_service` |
| Wpis za kogoś bez uprawnień kierownika | `403 permission_denied` |
| Dwie karty kierownika rozpatrujące ten sam wniosek | `409 already_decided` |
| Wpis na koncie nieaktywnym (zwolniony pracownik) | `409 user_inactive` |

Rok rozliczeniowy bierze się z daty początkowej i dlatego wniosek nie może
przechodzić przez sylwestra — inaczej jeden wpis musiałby dzielić dni między dwa
salda i mieć dwa wymiary naraz. Raz na rok trzeba złożyć dwa wnioski i to jest
tańsze niż tłumaczenie, czemu pula się nie zgadza.

Reguła ostatnia dubluje to, co widać w formularzu: listy „wybierz pracownika”
pokazują wyłącznie konta aktywne (patrz niżej). Serwer sprawdza to jeszcze raz, bo
ukrycie opcji w `<select>` nie jest zabezpieczeniem — żądanie da się złożyć ręcznie.
Ta sama reguła obowiązuje przy puli dni i przy dopisywaniu karty czasu. Nie dotyczy
natomiast POPRAWIANIA istniejących wpisów: dezaktywacja konta nie może zamrażać jego
historii tak, że nie da się w niej poprawić literówki.

### Listy wyboru pracownika

Wszystkie siedem dropdownów „wybierz pracownika” (urlopy, karty czasu, zadania,
nadgodziny) karmi jedna funkcja `services/getAllUsers.js`, a renderuje jeden komponent
`components/ui/userOptions.js`. Dzieli je na dwie role:

- **formularz zapisu** (wpisanie nieobecności, pula dni, nowa karta) — wyłącznie konta
  aktywne. Konto zwolnionego pracownika nie ma jak dostać urlopu;
- **filtr i raport** — wszyscy, ale zwolnieni w osobnej grupie „Byli pracownicy”.
  Ich wpisy nadal są w `Times`, `Absences` i `TaskEntries`, więc muszą dać się wyfiltrować.

Grupa „Byli pracownicy” pojawia się tylko wtedy, gdy ktoś w niej jest. Konta kiosku
(`role = 'editor'`) nie ma w żadnej z tych list — to konto współdzielone, nie człowiek.

### Kiosk

Kafelek osoby nieobecnej pokazuje rodzaj (L4, Urlop, Opieka) i termin powrotu,
zamiast wyglądać identycznie jak kafelek spóźnialskiego. Kolor neutralny —
w tym systemie bursztyn znaczy „teraz”, a nieobecność nie jest stanem „teraz”.

**Odbicie karty pozostaje możliwe.** Ktoś wraca z L4 dzień wcześniej albo wpada
na dwie godziny w środku urlopu; kafelek wtedy liczy jego czas normalnie,
a znacznik nieobecności przenosi się do rogu — bo „w pracy, choć miał być na
urlopie” to dokładnie ta sytuacja, o której kierownik ma wiedzieć.

Zatwierdzone nieobecności podpisują się też w „Teraz w toku” na
`/zadania/zarzadzaj`, przy nazwiskach w sekcji „bez timera”.

**Tablica odświeża się sama co 45 sekund** — z `/api/time/board?section=…`, tym
samym cyklem co „Teraz w toku” w raporcie kierownika (stała `LIVE_POLL_MS`
w `utils/live.js`). Bez tego odbicie zrobione na drugim urządzeniu, nowo
aktywowane konto i zatwierdzony przed chwilą urlop pojawiały się na ekranie
dopiero po ręcznym przeładowaniu. Odbicie karty dociąga tablicę od razu, nie
czekając na koniec cyklu.

Ekran w hali nie pokazuje przy tym żadnego komunikatu o błędzie sieci — inaczej
niż raport kierownika, gdzie taki napis jest. Na ścianie nie ma go kto przeczytać
ani co z nim zrobić, więc przy zerwanym łączu zostają ostatnie znane kafelki,
a odpytywanie wraca samo.

**Kafelki nie zmieniają kolejności w ciągu dnia.** Lista idzie zawsze porządkiem
pracowników, a nie „najpierw ci, którzy odbili” — inaczej przy odświeżaniu czyjś
kafelek uciekałby spod palca w chwili dotknięcia.

**Licznik odlicza do planowanego wyjścia, nie do sztywnej ósemki.** Zatwierdzone
na dziś *zostaję dłużej* i *wcześniejsze wyjście* przesuwają cel tym samym
wzorem co na [dniu zespołu](#dzień-zespołu):
`wejście + 8 h + zostaję dłużej − wcześniejsze wyjście`. Wniosek oczekujący
i *praca poza godzinami* nic nie zmieniają. Przy zgodzie podpis mówi
„Do wyjścia · wcześniej o 2h 0min” (albo „dłużej o …”), żeby dwa kafelki
z tą samą godziną wejścia i różnym licznikiem nie wyglądały na błąd tablicy.
Zgoda zatwierdzona w ciągu dnia wchodzi z najbliższym odświeżeniem (≤ 45 s).

| Licznik doszedł do zera | Etykieta | Podpis |
|---|---|---|
| bez zgody | **Czas do domu!** | Dotknij, aby wyjść |
| ze zgodą (±) | **Po czasie** | Po planowanym wyjściu |

Dawne „Nadgodziny · Ponad osiem godzin” zniknęło: nadgodziny to w tym systemie
zatwierdzony wniosek, nie sam upływ ósemki, a przy wcześniejszym wyjściu
napis pojawiałby się po sześciu godzinach.

Przesunięty cel jest **wyłącznie wyliczany** — `Times.endTime` karty otwartej
nadal zapisuje się jako „wejście + 8 h”, a zadanie nocne domyka na ósemkę jak
dotąd. Zapis przesuniętej godziny oznaczałby PUT z każdego kiosku przy każdej
zmianie zgody. Dane zgód daje `services/getShiftsForDay.js`, tylko do odczytu.

Po odbiciu wyjścia kafelek jest zielony, gdy `przepracowane + zatwierdzone
wcześniejsze wyjście ≥ 8 h` — ta sama reguła co `full` na dniu zespołu, więc
kiosk i ekran kierownika nie malują jednej karty na dwa kolory. Kolumna
`Times.overTime` nadal znaczy „≥ 8 h faktycznie” i trafia tak do eksportu.

Kafelek ze znacznikiem **`auto`** to karta, której nikt nie zamknął — domknęło
ją zadanie nocne o 3:00 na osiem godzin od wejścia. Zasady i korekta:
[Karty czasu](#karty-czasu).

Pełne przeładowanie strony o 3:30 (`components/stationClock.js`) zostaje mimo
pollingu: przy okazji podmienia kod aplikacji po wdrożeniu i odświeża sesję,
a kosztuje jedno żądanie na dobę.

Endpoint tablicy wyłącznie **czyta** i tak ma zostać — odpytuje go każdy kiosk
w firmie, a zapis wykonywany przy odczycie to dokładnie ta przyczyna, która
położyła serwer 21.08.2026 (zob. [Kiedy „aplikacja muli”](#kiedy-aplikacja-muli--co-sprawdzić)).

### Eksport

`/api/report/urlopy` w dwóch trybach: `nieobecnosci` (domyślny) i `salda`,
w formacie `csv` albo `xlsx` (zob. [Formaty plików](#formaty-plików)).
Salda to cudze dane, więc wyłącznie dla kierownika; nieobecności pracownik
pobiera w wersji własnej, niezależnie od tego, co poda w `userID`. Eksport
zawsze zwraca komplet, także gdy widok przyciął listę do 500 pozycji.

> `tryb=salda` nie ma przycisku w interfejsie — moduł nadgodzin taki ma,
> urlopowy nie. Zostaje wpisanie adresu z ręki.

### Czego moduł NIE robi

- Nie ZAPISUJE nic do tabeli `Times` ani do eksportu kart czasu — urlop nie
  tworzy wpisu obecności. Czyta ją natomiast
  [Dzień zespołu](#dzień-zespołu), żeby postawić nieobecność
  obok godzin.
- Nie zna grafiku pracy: planowane wyjście na tamtym ekranie jest wyliczane
  z odbicia karty, a nie odczytane z harmonogramu.
- Nie zna kalendarza zespołu ani limitu „ilu naraz może być na urlopie”.
- Nie przydziela dni na nowy rok sam z siebie — kierownik dopisuje wymiar podstawowy.
  Zaległe dni przechodzą same ([Pula dni](#pula-dni)).

## Zadania i projekty

Druga, **niezależna** oś ewidencji obok kart czasu. Karty (`Times`) mówią, że ktoś
był w pracy; zadania (`TaskEntries`) mówią, czym się zajmował. Nic się między nimi
nie waliduje — zapomniana karta nie blokuje raportowania, a brak raportu nie
podważa obecności.

### Kto co może

| | pracownik (`user`) | kiosk (`editor`) | kierownik (`manager`) |
|---|---|---|---|
| raportuje własne zadania | tak | **nie** | tak |
| zakłada projekty | nie | nie | tak |
| widzi zadania zespołu | nie | nie | tak (swoje sekcje) |
| poprawia cudze wpisy | nie | nie | tak, bez limitu daty |
| eksportuje CSV | nie | nie | tak |

**Kiosk nie raportuje zadań i to jest celowe.** Konto `editor` jest współdzielone
przez całą sekcję, więc jego wpis nie miałby właściciela. W praktyce znaczy to,
że każdy pracownik, który ma raportować zadania, potrzebuje **własnego, aktywnego
konta** — inaczej niż przy odbijaniu kart.

### Projekty — bez CLI

Projektami zarządza kierownik na `/zadania/projekty`, w przeglądarce. Świadomie
**nie ma** komend `project-*` w `scripts/admin.js`: skrypt trzyma własną, lustrzaną
kopię schematu, więc każda dopisana tam tabela to kolejne miejsce, gdzie schemat
może się rozjechać.

- Projektu **nie da się skasować**, tylko zarchiwizować — wpisy trzymają `projectID`
  historycznie. Archiwalny znika z wyboru, dane zostają.
- Projekt bez zaznaczonej sekcji jest **ogólnofirmowy** (widzą go wszyscy). To
  odwrotna wartość domyślna niż przy kierownikach, gdzie brak przypisań = nie widzi
  nikogo — tam chodzi o cudze dane osobowe, tu tylko o nazwę projektu.
- Kierownik nie przypisze projektu do sekcji spoza swojego zasięgu.

### Raportowanie — `/zadania`

Timer start/stop z licznikiem na żywo albo wpis ręczny od–do. Opis zadania jest
dowolnym tekstem, a aplikacja podpowiada wcześniejsze opisy z historii i pozwala
wznowić poprzednie zadanie jednym kliknięciem. Podpowiedzi buduje
`services/entrySuggestions.js` i sortuje je po **liczbie użyć**, więc codzienna
rutyna wypada wyżej niż coś zrobionego raz.

**Kafelki „Wznów” pracownik ustawia sobie sam.** Domyślnie jest ich sześć, ale
w panelu „Ustaw kafelki” (przy nagłówku, nad samymi kafelkami) da się wybrać
dowolną liczbę **od 4 do 32** — a niektóre z nich **przypiąć**. Kafelek przypięty
stoi zawsze na początku, w kolejności ustawionej strzałkami, i nie znika, choćby
tego zadania nie było w historii ani razu: opis i projekt wpisuje się ręcznie,
więc da się przypiąć czynność, którą się dopiero zaczyna robić. Pozostałe miejsca
dopełniają podpowiedzi z historii, z pominięciem par już przypiętych — bez tego
ten sam kafelek stałby na liście dwa razy. Kłódka na kafelku przypina i odpina
jednym kliknięciem; panel jest do porządkowania kolejności i do par, których
w historii nie ma.

**Kafelków można też nie chcieć w ogóle — wtedy wpisuje się `0`.** Sekcja znika
w całości: nie ma nagłówka, siatki ani pustego stanu, zostaje sam przycisk „Ustaw
kafelki”, bo bez niego ustawienia nie dałoby się cofnąć. Zero jest WARTOŚCIĄ tego
samego pola, a nie osobnym przełącznikiem obok: kafelki są jednym ustawieniem —
ile ich i które przypięte — a drugi magazyn na „czy w ogóle” dawałby panel
z dwiema prawdami do pogodzenia. **Wyłączenie niczego nie kasuje**: przypięcia
zostają w bazie i wracają w tej samej kolejności, gdy ktoś wpisze z powrotem
liczbę. Dlatego przy zerze nie obowiązuje reguła „nie więcej przypięć niż miejsc”
— inaczej schowanie sekcji wymagałoby najpierw odpięcia wszystkiego, czyli
skasowania dokładnie tego, czego pracownik nie chce stracić, tylko schować.
Powstało to z obserwacji, że jedna osoba trzyma tam swoje skróty, a druga nie
chce ich widzieć wcale.

Ustawienia siedzą **w bazie, nie w przeglądarce** (`Users.resumeTiles` na liczbę,
tabela `ResumeTiles` na przypięcia) — inaczej niż przełącznik „Grupuj takie same
zadania”, który jest w `localStorage`. Różnica jest zamierzona: liczba i kolejność
kafelków to TREŚĆ, którą pracownik ustawił, więc ma jechać za nim z komputera na
telefon i przeżyć wyczyszczenie przeglądarki. Przy okazji serwer zna ją w chwili
renderu, więc nie ma mrugnięcia po hydratacji.

Reguł pilnuje serwer (`services/resumeTiles.js` i `pages/api/entries/tiles.js`),
nie tylko formularz: liczba spoza zakresu (dozwolone jest `0` albo 4–20) to
`422 bad_count`, więcej przypięć niż miejsc (przy zerze reguła nie obowiązuje)
— `422 too_many_pins`, ta sama para projekt + opis dwa razy (bez względu
na wielkość liter i spacje) — `422 duplicate_pin`, a projekt spoza swojej sekcji
— `403 project_out_of_scope`. Cały panel zapisuje się JEDNYM żądaniem `PUT`,
które podmienia komplet ustawień; pozycje w tabeli są gęste (0, 1, 2…) i
przepisywane za każdym razem, więc nie ma dziur ani wierszy osieroconych po
zmniejszeniu liczby kafelków.

Kafelek, którego **projekt zarchiwizowano** (albo przeniesiono do cudzej sekcji),
zostaje na ekranie **wyszarzony i nieklikalny**, z wyjaśnieniem w dymku, zamiast
zniknąć po cichu albo wywalić się dopiero po kliknięciu — `/api/entries` i tak by
go odrzuciło. W panelu jego projekt widnieje jako „— niedostępny”, więc wiadomo,
co poprawić; zapisu takiego kafelka serwer nie przyjmie (`422 project_archived`).
Podpowiedź w tym samym stanie po prostu odpada z listy: jej nikt nie wybierał,
więc nie ma czego tłumaczyć.

Na **telefonie kafelek zajmuje całą szerokość ekranu**; od `sm` w górę kafelki
układają się w siatkę (2, 3 i 4 kolumny) o równych szerokościach. Wcześniej był
to `flex-wrap`, w którym każdy kafelek miał szerokość swojego napisu, przez co
rzędy się strzępiły — przy trzydziestu dwóch kafelkach byłoby to nie do czytania.

**Opis zadania zawija się na dwie linie**, nadmiar ucina wielokropek (pełna treść
zostaje w dymku i w panelu ustawień), a **nazwa projektu ma własną linię i nie
jest ucinana nigdy** — na każdej szerokości ekranu. Wcześniej opis stał na
`truncate`, czyli `white-space: nowrap`: nie tylko urywał się w pół słowa, ale
i wypychał nazwę projektu, bo flex woli ścisnąć sąsiada niż złamać element, który
sam zadeklarował, że się nie łamie. Ta sama pułapka i ta sama naprawa co
w wierszach listy dnia niżej. Dwie linie, a nie dowolna liczba, bo siatka
wyrównuje wysokość całego rzędu do najwyższego kafelka — bez sufitu jeden
rozbudowany opis rozpychałby cały rząd. Ucinanie robi klasa `.line-clamp-2`
z `styles/globals.css`: Tailwind jest tu w wersji 3.1, a `line-clamp-*` weszło
do rdzenia dopiero w 3.3.

**Dwa różne mechanizmy podpowiedzi, celowo.**

W **obu paskach timera** — „Nad czym pracujesz?” przed startem i „Pracujesz nad”
w trakcie — działa własna lista (`components/taskSuggest.js`): po **dwóch znakach**
rozwija się spis wcześniejszych zadań, każde z nazwą projektu obok, a wybór
wypełnia opis **i ustawia projekt**. Szuka po CAŁEJ historii, także gdy projekt nie
jest jeszcze wybrany — bo zdanie zaczyna się od tego, co się robi, a projekt ma się
dobrać sam. Fraza dopasowuje się bez względu na wielkość liter i **bez
diakrytyków**: „mape” znajduje „Mapę tras”.

Jedna różnica między paskami: w biegnącym timerze lista **nie otwiera się na samo
wejście w pole**, tylko przy pisaniu (albo strzałką w dół). Opis jest tam już
wpisany, więc otwarcie na fokus zasłaniałoby wpisy pod paskiem przy każdej
poprawce literówki. W biegnącym pasku wybór pozycji zapisuje się od razu — opis
i projekt jednym żądaniem `retag`, bez czekania na autozapis.

Pozostałe dwa pola opisu (wpis ręczny, edycja zamkniętego wpisu) zostają na
natywnym `<datalist>` filtrowanym po wybranym projekcie. Tam projekt jest już
wskazany, więc zawężenie do niego jest właściwym zachowaniem, a `<datalist>`
kosztuje zero kodu i działa na tablecie.

> **Podpowiedzi NIE odpytują serwera.** Filtrowana jest tablica, która przyjechała
> w propsach strony — jedno zapytanie w `getServerSideProps`, 50 pozycji z 90 dni.
> Przy pisaniu nie leci ani jedno żądanie i ani jedno zapytanie do SQLite.
> To nie jest przesadna ostrożność: baza jest synchroniczna, a całą firmę obsługuje
> jeden proces, więc zapytanie na każde naciśnięcie klawisza razy kilkanaście osób
> piszących naraz to dokładnie ten wzorzec, który
> [położył serwer 21.08.2026](#kiedy-aplikacja-muli--co-sprawdzić). Jeśli kiedyś
> zabraknie podpowiedzi, właściwą odpowiedzią jest podniesienie `LIMIT`
> w `services/entrySuggestions.js`, a **nie** przeniesienie wyszukiwania na serwer.

Czas liczy się **co do sekundy** (`TaskEntries.seconds`) i tak też jest pokazywany
(„2h 15min 07s”). Wpis potrafi trwać pół minuty — „odbiłem maila”, „podpis na
dokumencie” — a przy zaokrąglaniu do minut taki wpis miał wymiar 0 i nie dawał się
nawet poprawić: formularz edycji odsyłał godziny bez sekund, więc walidacja
„koniec musi się różnić od początku” odrzucała własny wpis. Pola godzin nadal
pokazują „HH:mm”; nietknięte odsyłają oryginalne sekundy (`keepSeconds`
w `utils/`), ręczna zmiana godziny zeruje je.

**Opis i projekt biegnącego timera poprawia się w miejscu**, bez zatrzymywania
licznika — ludzie klikają Start, żeby czas nie uciekał, a co robią, dopisują
chwilę później. Opis zapisuje się 800 ms po ostatnim znaku, projekt natychmiast;
Enter, wyjście z pola, Stop, przełączenie zakładki i zamknięcie karty wypychają
kolejkę od razu, więc nic nie ginie. Zapis idzie akcją `retag` i celowo **nie**
odświeża strony (inaczej kursor wypadałby ze środka zdania).

**Biegnący timer widać w pasku karty przeglądarki** — tytuł strony to
„1:21:35 · Opis — Punktualnik”, na każdej podstronie, nie tylko na `/zadania`
(tak działa Clockify). Licznik na stronie widzi tylko ten, kto na nią patrzy;
do paska kart sięga się wzrokiem z innej zakładki i właśnie wtedy trzeba wiedzieć,
że czas wciąż leci. Dane daje `/api/entries/timer` — własny biegnący wpis i nic
więcej, osobno od managerskiego `/api/entries/running`. Sekundy liczy serwer
(znaczniki są bez offsetu strefy), przeglądarka dorabia je między odpytaniami
i odświeża stan raz na minutę; Start i Stop widać w tytule natychmiast. Karta
schowana w tle nie odpytuje serwera — tytuł tyka lokalnie, a timer zatrzymany
w innej karcie poprawia się przy powrocie do tej.

**Strona `/zadania` sama zauważa, że jej dane się zestarzały.** Sekcja „Pracujesz
nad” i lista dni jadą na propsach z `getServerSideProps`, a te odświeża tylko
akcja wykonana na tej karcie — pasek „W toku” tymczasem dociąga swój stan z SWR
przy każdym powrocie do aplikacji. Rozjazd był widoczny gołym okiem: timer
wystartowany na telefonie i podmieniony przy komputerze zostawiał na telefonie
pasek z NOWYM zadaniem i sekcję ze STARYM, odliczającą czas wpisu, którego już
nie ma. Strona odpytuje więc `/api/entries/timer` tym samym kluczem SWR co pasek
(czyli **bez dodatkowego ruchu** — `dedupingInterval` zlewa je w jedno zapytanie)
i gdy `id` biegnącego wpisu rozjedzie się z propsami, cicho dociąga świeże przez
`router.replace`. Osobno, nie częściej niż raz na minutę, powrót na kartę
(`visibilitychange` oraz `pageshow` z `persisted` — na iPhonie aplikacja wraca
z bfcache i to pierwsze potrafi nie paść) odświeża stronę w całości, bo wpis
dopisany ręcznie gdzie indziej nie zmienia żadnego `id`. Pisanie w opisie jest
przy tym bezpieczne: `router.replace` nie odmontowuje komponentów, a szkic resetuje
się dopiero przy zmianie `running.id`.

**„Wznów zadanie” przy biegnącym timerze przełącza się na nowe zadanie**: zamyka
bieżący wpis i startuje kolejny jedną transakcją, tym samym znacznikiem czasu —
bez dziury w dniu i bez zakładki. Przełączenie w ciągu **10 sekund** od startu
kasuje poprzedni wpis: to korekta pomyłki („nie ten projekt”), a nie praca.
Dzieje się to tylko na jawne żądanie (`replaceRunning` w żądaniu); zwykły start
nadal odbija się o `409 already_running`, żeby druga zakładka nie zamykała po
cichu wpisu, o którym nic nie wie.

Reguły, których pilnuje sama baza albo SQL — nie da się ich obejść przez API:

| Reguła | Zachowanie |
|---|---|
| Jeden biegnący timer na osobę | drugi start → `409 already_running` (UNIQUE INDEX) |
| Wpisy nie mogą na siebie nachodzić | `409 overlap`; styk godzin (12:00–13:00 po 10:00–12:00) przechodzi |
| Pracownik edytuje tylko dziś i wczoraj | `409 edit_window_closed` (kierownika okno nie wiąże — `boundByEditWindow` w `services/roles.js`) |
| Momenty równe co do sekundy (10:00:00–10:00:00) | `422 bad_range` — to pomyłka, nie „pełna doba" |

Doba robocza zaczyna się o **3:00**, nie o północy (ta sama granica, której używają
karty czasu). Dzięki temu zmiana kończąca się o 1:00 należy do dnia, w którym się
zaczęła, a o 1:00 w nocy wciąż edytowalny jest dzień, który kalendarzowo minął.
Wpis 22:00–01:00 zapisze się jako 3 godziny w dobie rozpoczęcia.

**Zapomniany timer** domyka się sam na koniec doby roboczej, w której wystartował —
timer zostawiony w piątek zamknie się w sobotę o 3:00, a nie w poniedziałek.
Wpis dostaje flagę „domknięty automatycznie" i żółty pasek; edycja jest
potwierdzeniem i flagę zdejmuje. Nie ma tu crona — domykanie dzieje się przy okazji
wejścia na stronę, więc działa też na Mikrusie.

### Pusty timer — przypomnienia i zamknięcie po 30 min

Start bez opisu i projektu jest dozwolony, ale timer zapomniany w tym stanie
biegł do 3:00 i zostawiał wpis, z którego raport nic nie wyczyta. Teraz liczą
się trzy progi od godziny startu (stałe w `utils/emptyTimer.js`, wspólne dla
serwera i przeglądarki):

| Po | Co się dzieje | Kto to robi |
|---|---|---|
| 15 min | czerwony baner pod paskiem „W toku” na każdej stronie i dymek systemowy przeglądarki | przeglądarka (`components/emptyTimerNudge.js`) |
| 20 min | baner z dopiskiem „kierownik dostał powiadomienie”, drugi dymek i mail: `To` = pracownik, `Cc` = kierownicy sekcji | budzik (`services/emptyTimerJob.js`) |
| 30 min | wpis zamknięty na **start + 30 min** z opisem „brak opisanej czynności” w projekcie „do usunięcia” | budzik |

„Pusty” znaczy **oba pola puste**: brak projektu i opis z samych spacji albo
pusty. Timer z samym projektem albo samym opisem tej reguły nie podlega
i dalej biegnie do 3:00 — to decyzja, nie przeoczenie.

**Karta przeglądarki miga** od progu 15 minut: co sekundę tytuł przełącza się
na „⚠ Opisz timer!”, a ikona na czerwony wykrzyknik (`utils/tabBlink.js`,
wpięte w `components/timerTitle.js`, jedyne miejsce, które ustawia tytuł).
Działa bez żadnej zgody, na każdej podstronie, i gaśnie w chwili zapisania opisu
albo projektu. Miganie tyka z Web Workera, nie ze zwykłego `setInterval`:
Chrome dławi timery w karcie schowanej dłużej niż 5 minut do jednego wybudzenia
na minutę, a to właśnie karta w tle ma zwrócić na siebie uwagę. Sam próg
w takiej karcie bywa zauważony do minuty później (licznik tyka na stronie),
ale kiedy już miga, miga co sekundę.

Dymek systemowy wymaga zgody. Przeglądarka pyta o nią przy kliknięciu **Start**
pustego timera, bo tylko w odpowiedzi na gest użytkownika w ogóle pozwala zapytać.
Odmowa niczego nie psuje, zostaje baner. Przed pokazaniem dymka karta dociąga
świeży stan timera — karta w tle nie odpytuje serwera i bez tego alarmowałaby
o timerze opisanym przed chwilą w innej karcie.

**Projekt „do usunięcia” jest systemowy** (`Projects.isSystem = 1`, zakłada się
sam przy starcie). Nie ma go w selektach timera, wpisu ręcznego, edycji ani
kafelków, w podpowiedziach ani na `/zadania/projekty`; nie da się go
przemianować ani zarchiwizować (`403 system_project`). API odrzuca go także przy
POPRAWIANIU wpisu, który już na nim wisi — poprawka ma wskazać prawdziwy projekt.
Jest natomiast w filtrze raportu kierownika, bo tam trzeba te wpisy znaleźć.

**Nic nie kasuje się samo.** Wpis stoi na liście dnia na czerwono, z opisem, co
się stało, bez przycisku „wznów” i poza grupowaniem. Pracownik (dziś i wczoraj)
albo kierownik (bez limitu) poprawia go edycją albo usuwa.

Szczegóły, które łatwo przeoczyć:

- **Zamknięcie ma koniec o start + 30 min, nie „teraz”** — wynik nie zależy od
  tego, kiedy budzik tyknął ani czy proces leżał. Flaga `autoClosed` zostaje 0:
  ona znaczy „domknięty na granicy doby” i wysyła nocny mail, który tu mówiłby
  nieprawdę.
- **Stan jest w wierszu** (`TaskEntries.emptyStage`: 1 = mail poszedł,
  2 = zamknięty), nie w `JobRuns` — dotyczy pojedynczego wpisu, nie okresu.
  Ustawiany PRZED wysyłką, więc restart nie wyśle maila drugi raz.
- **Opis wpisany w ostatniej sekundzie wygrywa**: warunki „biegnie” i „pusty”
  siedzą w samym `UPDATE`, jak przy `retag`.
- **Po przestoju procesu** wpis mający już 30 minut zostaje tylko zamknięty,
  bez spóźnionego maila „zostanie zamknięty”.
- Przesunięcie godziny startu wstecz liczy się jak każda inna: pusty timer
  przestawiony na 40 minut temu zamknie się przy najbliższym tyknięciu.

**Powtórzenia da się zwinąć — „Grupuj takie same zadania”.** Checkbox nad listą
dni skleja wpisy o **tym samym opisie i tym samym projekcie** w jeden wiersz
z licznikiem („3”), łącznym wymiarem i rozpiętością godzin; kliknięcie rozwija
składowe, każdą z pełnym kompletem przycisków. Ludzie wracają w ciągu dnia do tej
samej czynności po kilka razy, a dzień z kilkunastoma wpisami jest ścianą tekstu,
w której nie widać, ile łącznie na czym zeszło. Domyślnie **wyłączone** — to
dodatek do widoku, nie nowy widok.

Trzy rzeczy warte zapamiętania:

- **Godziny na wierszu grupy to ROZPIĘTOŚĆ, nie ciągła praca.** „16:51–17:46”
  przy wymiarze 12 minut znaczy, że między wpisami było coś innego. Wymiar zawsze
  jest sumą składowych, nigdy różnicą krańców — wyjaśnia to podpowiedź pod kursorem.
- **Suma dnia w nagłówku się nie zmienia.** Liczy się ją z płaskiej listy, przed
  grupowaniem — checkbox nie ma prawa ruszyć liczby, którą ktoś przepisuje do
  zestawienia.
- **Wpisy domknięte automatycznie zostają osobno**, także przy włączonym
  grupowaniu. Mają własne ostrzeżenie i bursztynowy pasek, a zwinięcie schowałoby
  właśnie ten sygnał; to zarazem jedyne wpisy, które bywają bez projektu i opisu.

Na wierszu grupy jest **wyłącznie „wznów”**. Poprawka i kasowanie dotyczą
konkretnych godzin, więc żyją przy wpisach, po rozwinięciu — kosz na grupie
kasowałby jednym kliknięciem pół dnia pracy, bez cofnięcia.

Ustawienie siedzi w `localStorage` (klucz `zadania:grupuj`), jak motyw — jest
ustawieniem widoku, nie daną pracownika, więc nie ma go w bazie ani w raportach.
Płynie z tego jedno: **żyje w jednej przeglądarce** (na tablecie trzeba je włączyć
osobno), a po wejściu na stronę pierwsza klatka jest niepogrupowana, bo serwer nie
zna tej wartości w chwili renderu. Sama logika zwijania to czysta funkcja
w `utils/groupEntries.js` — grupuje po tej samej parze (projekt, opis), po której
`services/entrySuggestions.js` buduje kafelki „wznów”.

**Wiersz wpisu ma stałą prawą krawędź.** Godziny, wymiar i przyciski
▶ / ✎ / 🗑 stoją w jednej kolumnie niezależnie od długości opisu — długi opis
zawija się na kolejne linie, zamiast wypychać resztę wiersza niżej. Wcześniej
wiersz był jednym `flex flex-wrap` i to właśnie robił: `truncate` na opisie
ustawia `white-space: nowrap`, więc naturalna szerokość opisu była ogromna,
a flex zawijał pozostałe elementy, zamiast ścisnąć ten jeden. Na telefonie
prawa kolumna schodzi pod opis, dosunięta do prawej.

### Raport kierownika — `/zadania/zarzadzaj`

Na samej górze **„Teraz w toku”** — migawka bieżącej pracy zespołu: kto ma
uruchomiony timer (projekt, opis, od której godziny i ile już trwa), a pod spodem
kto timera nie ma, z godziną ostatniego wpisu i dzisiejszym dorobkiem. Licznik
tyka na żywo, a sama lista dociąga się z `/api/entries/running` co 45 sekund, bez
przeładowywania raportu. Karta schowana w tle nie odpytuje serwera; powrót do niej
odświeża dane od razu.

Ta sekcja **nie podlega filtrom** spod spodu — pokazuje stan na teraz, a nie
wycinek okresu, więc zakres dat czy wybrany projekt nie mają tu czego zawężać.
Timer biegnący ponad 8 godzin dostaje żółte tło: to prawie zawsze zapomniany
licznik, a auto-domknięcie złapie go dopiero o 3:00.

Zawężenie po **sekcji konta**, nie po sekcji wpisu — jedyne takie miejsce w module
i celowo. `token.section` jest zapiekany w JWT przy logowaniu, więc pracownik
przeniesiony do innego działu startuje nowe wpisy ze starą sekcją aż do
przelogowania; przy zawężeniu po sekcji wpisu ta sama osoba wisiałaby jako
„w toku” u poprzedniego kierownika i jako „bez timera” u obecnego.

Brak timera nie znaczy braku pracy: aplikacja nie prowadzi rejestru urlopów ani
zwolnień, a zadania wolno dopisać ręcznie po fakcie. Lista jest podpowiedzią,
z kim warto zamienić słowo — nie listą obecności.

Filtry (zakres dat, projekt, pracownik, nazwa zadania, próg długości wpisu) żyją
w adresie, więc widok da się zalinkować i odświeżyć. Dalsza zawartość: kafelki
podsumowania, rozbicie wg projektów z udziałem procentowym, zestawienie
**obecność vs zaraportowano** per pracownik oraz lista wpisów. Wszystkie te
zestawienia liczą wyłącznie wpisy **zamknięte** — biegnący timer nie ma jeszcze
wymiaru i wchodzi do statystyk dopiero po zatrzymaniu.

Szukanie po nazwie zadania ignoruje wielkość liter **i ogonki** — „sruby” znajdzie
„Śruby montażowe”. SQLite sam tego nie potrafi (jego `LIKE` i `lower()` kończą się
na ASCII), więc porównanie robi funkcja `plContains` zarejestrowana w
`services/entryStats.js`. Filtr zawęża też kafelki, rozbicia i eksport CSV; jedyne,
czego nie rusza, to obecność z kart czasu — ta nie zna pojęcia zadania, więc przy
takim filtrze „Pokrycie” czytamy jako udział szukanych zadań w czasie w pracy.

Kolumna „Różnica” jest **wskazówką, gdzie brakuje raportowania — nie podstawą
rozliczeń**. Obecność pochodzi z kart czasu, zaraportowany czas z wpisów zadań;
to dwie osobne ewidencje i aplikacja nigdy nie każe im się zgadzać.

Kierownik może poprawiać i dopisywać wpisy **bez ograniczenia daty** — cudze
i **własne** — inaczej starszy błąd zostałby w bazie na zawsze, bo pracownik go już
nie sięgnie. Korekta CUDZEGO wpisu zostawia podpis („popr. Anna”); własna poprawka
nie, bo nie ma komu o niej mówić. Regułę trzyma jeden predykat
(`boundByEditWindow` w `services/roles.js`), czytany zarówno przy edycji i usuwaniu
wpisu, jak i przy wpisie ręcznym — dlatego kierownik ma na `/zadania` aktywny ołówek
przy każdym dniu i pole daty zamiast wyboru „dziś/wczoraj”. Timera za nikogo nie
uruchamia ani nie zatrzymuje: nie wie, kiedy tamten faktycznie zaczął i skończył.

**Obok ołówka jest kosz.** Wpis dopisany „dla zabawy”, duplikat wklejony dwa razy
albo praca zaraportowana na złym koncie nie da się naprawić poprawką — zostałby
w sumach jako czyjaś praca, tylko pod inną nazwą. Kliknięcie kosza nie kasuje od
razu: wiersz zamienia się w pytanie z **obowiązkowym powodem**, bo znika cudza
praca, a nie własna notatka (na `/zadania` pracownik potwierdza usunięcie
własnego wpisu zwykłym „na pewno?”).

Wpis znika z bazy **na stałe** — `TaskEntries` nie ma statusów ani miejsca na
notatkę, więc kasujemy tak samo, jak robi to pracownik u siebie. Powód trafia do
logu serwera (`pm2 logs`, wpis `wpis usunięty przez kierownika` z id, właścicielem
i wymiarem) i to jest jedyny ślad, jaki bez tabeli audytu zostaje. Przy własnym
wpisie log milczy — nie ma komu o tym mówić, dokładnie jak przy podpisie „popr.”.

Poprawka idzie wprost z tabeli wpisów — ołówek w wierszu otwiera projekt, opis,
datę i godziny. Reguły są te same co przy pracowniku (kolizje, `10:00–10:00`), bez
okna „dziś i wczoraj”. Do wyboru są projekty **sekcji pracownika**, a nie kierownika
— to jego zasięgiem API sprawdza wybór, więc lista z sekcji kierownika podsuwałaby
pozycje kończące się odmową. Projekt, na którym wpis już wisi, zostaje na liście
nawet po archiwizacji: inaczej archiwizacja zamrażałaby stare wpisy i nie dałoby się
poprawić w nich literówki. Przenieść wpis **na** projekt archiwalny nadal nie można.

Tabela na ekranie pokazuje najwyżej **200 wpisów** (przy większej liczbie pojawia
się komunikat) — każdy wiersz jedzie do przeglądarki jako dane strony i przy 500
payload przekraczał próg Next.js. **Eksport CSV limitu nie ma.**

Na telefonie lista wpisów to **karty**, nie tabela: siedmiu kolumn nie da się czytać
wodząc palcem po każdym wierszu. Formularz poprawki jest ten sam w obu układach
(`EntryForm`), więc reguły i zachowanie nie rozjeżdżają się między ekranami.
Podsumowania „wg projektów” i „wg pracowników” zostają tabelami, ale w kontenerze
przewijanym w poziomie — inaczej rozpychały cały dokument szerzej niż ekran.

#### Jak powstał wpis — ręczne, edytowane, auto

Kafel **„Prawidłowe wpisy”** i pasek pod kafelkami dzielą wpisy okresu na cztery
rozłączne kategorie, liczone **od liczby wpisów** (nie od czasu). Pierwszeństwo
idzie od góry, więc wpis ręczny, któremu potem poprawiano godziny, liczy się raz,
jako ręczny:

| Kategoria | Znacznik | Kiedy |
|---|---|---|
| ręczny | `RĘCZNY` | pracownik dopisał wpis formularzem „Dodaj wpis ręcznie” |
| czas edytowany | `EDYT.` | wpis z timera, ale właściciel zmienił godzinę startu (także biegnącego timera) albo końca |
| auto | `AUTO` | domknięty za pracownika: na granicy doby o 3:00 albo jako pusty timer po 30 min |
| z timera | — | Start i Stop, godziny nieruszane — „prawidłowy” |

W tabeli „Wg pracowników” kolumna **„Poza timerem”** to odsetek trzech pierwszych
kategorii u danej osoby (rozbicie w podpowiedzi po najechaniu), a w eksporcie wpisów
kolumna „Pochodzenie”. Na osi dnia w „Aktualnym stanie” (tor zadań) wpis ręczny
ma **ukośne paski**, a wpis z edytowanym czasem **kropki** — wzór leży na samym
odcinku, więc przy krótkich zadaniach niczego nie zasłania; szczegół mówi dymek.
**Pracownik tego nie widzi**: kolumny `TaskEntries.origin`
i `timeEdited` czytają wyłącznie `services/entryStats.js` i `services/dayTasks.js`
(oba za bramką `canSeeTeamTasks`), a do odpowiedzi API pracownika i strony
`/zadania` nie trafiają (nie ma ich w `COLS` w `services/taskEntries.js`).

Korekta kierownika na cudzym wpisie flagi „edyt.” **nie ustawia** — ma własny
podpis „popr.” i nie obciąża pracownika — ale też jej **nie zdejmuje**, bo zmiana
pracownika i tak się wydarzyła. Zmiana samego opisu albo projektu to nie edycja
czasu. Wpis, który kierownik dopisał za kogoś (`origin = 'manager'`, dziś możliwy
tylko przez API), liczy się jako prawidłowy.

**Wpisy sprzed wdrożenia mają kategorię odtworzoną w przybliżeniu** (migracja
`migrateEntryOrigin` w `services/db.js`, jednorazowo): wpis utworzony nie wcześniej
niż swój koniec to „ręczny”, a wpis z timera z początkiem innym niż chwila
utworzenia to „edyt.”. Nie da się odtworzyć samej zmiany końca, edycji we wpisie
poprawianym potem przez kierownika (zostaje nieoznaczony) ani odróżnić wpisu
ręcznego z końcem w przyszłości (wpada do „edyt.”). Od wdrożenia dane są dokładne.

Wdrożenie tej zmiany **zawiera DDL i backfill** (dwa `ALTER TABLE ADD COLUMN`
i dwa `UPDATE` na `TaskEntries`), które wykonają się już przy `npm run build`.
Przed buildem zrób więc kopię (`sqlite3 "$SQLITE_PATH" ".backup kopia.sqlite"`),
a w logu szukaj wpisu `[db] migracja: dodano TaskEntries.origin i timeEdited`
z liczbą odtworzonych wpisów. Stary kod nowych kolumn nie zauważy, więc cofnięcie
wersji nie wymaga przywracania kopii.

### Eksport

`/api/report/zadania` — jak eksport nadgodzin, CSV albo XLSX (zob.
[Formaty plików](#formaty-plików)). Tylko `manager`, zawsze zawężony do
jego sekcji, nawet gdy jawnie poda `userID` kogoś z zewnątrz.

| Parametr | Znaczenie |
|---|---|
| `tryb=wpisy` | pojedyncze wpisy ze wszystkimi szczegółami |
| `tryb=projekty` | zbiorczo wg projektów: osoby, wpisy, czas, udział % |
| `tryb=porownanie` | obecność vs zaraportowano per pracownik |
| `from`, `to` | zakres dat (wymagane, `YYYY-MM-DD`) |
| `projectID`, `userID`, `minMinutes` | filtry, opcjonalne |
| `q` | fragment nazwy zadania; bez wielkości liter i ogonków, do 100 znaków |
| `format=csv` (domyślnie) / `format=xlsx` | format pliku |

Czas jest w dwóch kolumnach: godziny dziesiętnie (`2,50` — do sumowania
w arkuszu) i tekst `2h 30min` dla człowieka. Tryb `wpisy` jako jedyny nie ma
limitu wierszy, więc oba formaty zapisuje STRUMIENIOWO.

## API zadań

Każdy pracownik z własnym kontem może sterować **własnymi** zadaniami ze skryptu, skrótu,
agenta AI albo innego systemu. Klucze tworzy się na stronie `/users/klucze-api`, do której
prowadzi link z profilu. Kiosk nie ma kluczy, bo jego konto jest współdzielone.

Instrukcja dla pracownika jest w aplikacji: `/users/klucze-api/instrukcja`. Ta sekcja opisuje
API od strony utrzymania. Przykłady z instrukcji uruchamia `scripts/apidocs-check.js`, więc po
zmianie zachowania API trzeba zmienić obie strony.

```bash
curl -H "Authorization: Bearer $PUNKTUALNIK_KEY" https://opss.pl/api/v1/timer
curl -X POST -H "Authorization: Bearer $PUNKTUALNIK_KEY" -H "Content-Type: application/json" \
     -d '{"projectID": 3, "description": "Przegląd umowy"}' https://opss.pl/api/v1/timer/start
```

| Metoda i ścieżka | Uprawnienie | Co robi |
|---|---|---|
| `GET /api/v1/me` | dowolne | dane konta i klucza |
| `GET /api/v1/projects` | `read` | projekty, na które można raportować |
| `GET /api/v1/entries?from=&to=` | `read` | własne wpisy, najwyżej 31 dni; domyślnie dziś |
| `GET /api/v1/entries/:id` | `read` | jeden własny wpis |
| `POST /api/v1/entries` | `entries:write` | wpis ręczny: `projectID`, `description`, `data`, `from`, `to` |
| `PUT /api/v1/entries/:id` | `entries:write` | pełna podmiana zamkniętego wpisu, te same pola |
| `DELETE /api/v1/entries/:id` | `entries:delete` | skasowanie wpisu, nieodwracalne |
| `GET /api/v1/timer` | `read` | biegnący timer albo `null` |
| `POST /api/v1/timer/start` | `timer` | `projectID`, `description`; `replaceRunning: true` przełącza zadanie |
| `PATCH /api/v1/timer` | `timer` | `projectID`, `description`, `from`; pola pominięte zostają bez zmian |
| `POST /api/v1/timer/stop` | `timer` | zatrzymanie; bez opisu albo projektu daje 422, a licznik biegnie dalej |

Godziny (`startedAt`, `endedAt`, `from`, `to`) są w czasie aplikacji, bez strefy. Doba robocza
(`data`) zaczyna się o 3:00.

| Kod | `error` | Znaczenie |
|---|---|---|
| 400 | `bad_project`, `bad_range`, `range_too_long`, `nothing_to_change`, `bad_body` | złe parametry |
| 401 | `invalid_api_key` | klucz nieznany, odwołany, wygasły albo unieważniony; powodu celowo nie podajemy |
| 403 | `insufficient_scope`, `project_out_of_scope` | brak uprawnienia klucza albo projekt poza zasięgiem |
| 404 | `not_found`, `project_not_found` | także wpis innej osoby |
| 409 | `already_running`, `not_running`, `entry_running`, `overlap`, `edit_window_closed` | konflikt ze stanem danych |
| 415 | `json_required` | body nie jest JSON-em |
| 422 | `incomplete`, `invalid`, `future_entry`, `bad_time`, `bad_range` | dane niezgodne z regułami; `message` po polsku |
| 429 | `rate_limited`, `too_many_failures` | patrz `Retry-After` |
| 503 | `busy` | baza chwilowo zajęta; ponów po `Retry-After` |

### Zasady bezpieczeństwa

- **Klucz działa wyłącznie w `/api/v1`.** Nie daje dostępu do kart czasu, urlopów, nadgodzin ani
  kont. `getActiveToken` celowo nie zna kluczy. **Nie dodawaj ich tam**: to jedyna granica między
  kluczem a resztą aplikacji.
- **Tylko własne wpisy i tylko dziś i wczoraj, także dla kierownika.** Wyciek jego klucza nie może
  pozwolić na przepisanie historii sekcji. Do korekt służy panel.
- **W bazie leży SHA-256 klucza.** Klucz ma 256 losowych bitów, więc to wystarcza, a PBKDF2 przy
  każdym żądaniu byłby tanim DoS-em na jedyny proces.
- **Utworzenie klucza wymaga hasła i wysyła mail do właściciela.** Inaczej przejęta na chwilę sesja
  dawałaby dostęp, który przeżywa wylogowanie.
- **Zmiana hasła, `admin.js logout`, `passwd` i `deactivate` unieważniają wszystkie klucze konta.**
  Obowiązuje też data ważności: 30, 90, 180 albo 365 dni.
- **Limity na użytkownika:** 120 odczytów i 30 zapisów na minutę, 5 aktywnych kluczy, body do 16 kB.
  Liczniki są w pamięci procesu (`/api/health`, pole `api`).
- **Klucz wyłącznie w nagłówku.** Parametr w adresie trafiłby do logów Cloudflare. Nie ma też CORS:
  klucz nie powinien lądować w JS na stronach.
- **Ślad:** `pm2 logs Punktualnik | grep '\[audit\]'` pokazuje numer klucza przy każdym utworzeniu,
  zmianie i skasowaniu wpisu oraz przy utworzeniu i odwołaniu klucza. Sam klucz nigdy nie trafia do
  logu.

### Znacznik „API” u kierownika

`TaskEntries.apiKeyID` wskazuje klucz, który utworzył wpis. Kierownik widzi znacznik w
`/zadania/zarzadzaj`, w kolumnie „Przez API” eksportu i w dymku na osi `/urlopy/stan`. Znacznik
**nie zmienia kategorii ani odsetka prawidłowych wpisów**: start i stop z API to „z timera”, a wpis
ręczny z API to „ręczny”. Kolumny nie ma w `COLS`, więc pracownik jej nie dostaje.

### Czego klucz nie rozwiązuje

Klucz z uprawnieniem `timer` pozwala skryptowi symulować pracę w raporcie zadań. Znacznik to
pokazuje, ale nie blokuje. Program z kluczem wysyła nazwy projektów, klientów i opisy tam, dokąd
sam zechce, także do dostawcy modelu AI. To sprawa zasad w firmie, nie kodu.

### Test

`scripts/apitest.js` sprawdza na żywej aplikacji izolację, uprawnienia, unieważnianie i limity.
Pisze do bazy, więc odmawia pracy poza lokalnym adresem. Sposób uruchomienia opisuje nagłówek
pliku. Liczniki limitów żyją w procesie, więc przed kolejnym przebiegiem zrestartuj aplikację.

## Podsumowania miesięczne — `/zadania/podsumowanie`

Raport miesiąca dla każdego pracownika z osobna, wyłącznie dla kierowników z imiennej
listy `MONTHLY_REPORT_EMAILS` (`services/roles.js`) i w ich sekcjach
(`canSeeMonthlyReports` + `services/scope.js`). Pozostali kierownicy nie widzą ani
pozycji w menu, ani ekranów, ani API. Pozycja „Podsumowania”
stoi na końcu grupy „Zespół” — to ekran otwierany raz w miesiącu.

Dwa ekrany:

- **lista zbiorcza** (`/zadania/podsumowanie`) — tabela na sekcję, wiersz na osobę,
  wybór miesiąca i przycisk przeliczenia; nazwisko otwiera raport;
- **raport pracownika** (`/zadania/podsumowanie/[id]?miesiac=RRRR-MM`) — następca
  raportów HR składanych dotąd ręcznie z Clockify. Ma własny układ do wydruku
  („Drukuj / PDF” — nawigacja i formularz oceny znikają).

Jedyne miejsce, w którym spotykają się cztery źródła: karty czasu, nieobecności,
wnioski o nadgodziny i wpisy zadań. To wskazówka dla kierownika, nie podstawa
rozliczeń.

### Migawka, nie widok na żywo

Raport jest zapisany w tabeli `MonthlyReports` (wiersz na osobę i miesiąc, metryki
w kolumnie `payload` jako JSON, pole `v` to wersja kształtu). Zapisuje go zadanie
`raport-miesieczny` (`services/monthlyReportJob.js`) na wspólnym budziku —
**1. dnia miesiąca o 3:00**, za miesiąc poprzedni, po nocnym domknięciu kart.
Przestój jest nadrabiany, a przy pierwszym uruchomieniu na danej bazie raport
powstaje od razu (nic nie wysyła, więc wdrożenie nie ma czego się bać).

Dane wsteczne są zmienne — kierownik poprawia karty bez limitu daty, L4 wpisuje
się po fakcie — dlatego migawkę da się **przeliczyć** przyciskiem na liście.
Przeliczenie obejmuje zawsze całe sekcje kierownika (jedna osoba zmienia średnią
zespołu) i zostawia podpis: kiedy i kto. Tym samym przyciskiem generuje się
miesiąc sprzed wdrożenia. Bieżącego, niezamkniętego miesiąca wygenerować się nie da.

Wykresy „na tle poprzednich miesięcy” czytają do sześciu ostatnich migawek tej
samej osoby — miesiąc, którego nikt nie wygenerował, po prostu się na nich nie pojawi.

### Co znaczą liczby

Rachunek siedzi w `utils/monthlyReport.js` (bez bazy), zapytania
w `services/monthlyReport.js` — siedem zapytań na cały miesiąc, nie na osobę.

| Liczba | Definicja |
|---|---|
| Dni robocze | poniedziałek–piątek bez świąt (`services/workingDays.js`), jednakowo dla wszystkich |
| Dni przepracowane | dni robocze z odbitą kartą czasu **albo** z zaraportowanym zadaniem |
| Nieobecności | dni robocze bez pracy objęte zatwierdzonym wnioskiem, z podziałem na rodzaje; także dzień wolny odebrany z nadgodzin |
| Dni bez ewidencji | dni robocze bez karty, bez wpisów i bez nieobecności |
| Frekwencja | przepracowane / robocze — każda nieobecność, także urlop i L4, ją obniża; luki pokazują „dni bez ewidencji” |
| Łączne godziny | cały zaraportowany czas miesiąca, z weekendami |
| Średnia dzienna | czas zaraportowany w dni robocze / dni przepracowane |
| Średnia zespołu | suma czasu sekcji / suma przepracowanych dni sekcji (ważona; tylko osoby, które zadania raportują; bez kierowników — ci widzą swoją średnią na tle zespołu, ale jej nie tworzą) |
| Czas prywatny | udział projektu „Prywacizna” w łącznych godzinach |
| Pokrycie obecności | zaraportowany czas / czas obecności wg kart |
| Nadgodziny | suma zatwierdzonych wniosków z miesiąca, bez rozliczeń dni (niżej) |

Rzeczy, które wyszły dopiero na danych produkcyjnych i są w rachunku celowo:

- **Dzień przepracowany to karta ALBO zadanie.** Dyrekcja kart nie odbija, a zadania
  raportuje — według samych kart miałaby zero dni pracy. Rozjazd obu źródeł raport
  pokazuje osobno („karta bez zadań”, „zadania bez karty”).
- **Praca wygrywa z wnioskiem** — kto pracował w dniu zatwierdzonego urlopu, ma
  dzień przepracowany, a raport to odnotowuje.
- **Kto zadań nie raportuje wcale, nie ma średniej** (zamiast „0 h”) i nie ściąga
  w dół średniej zespołu.
- **Weekendy i święta nie wchodzą do średniej**: godziny trafiłyby do licznika,
  a dnia w mianowniku by nie było.
- **Wniosek nadgodzinowy od 8 h wzwyż to rozliczenie dnia, nie nadgodziny**
  (`OVERTIME_BOOKKEEPING_MIN`): bilans otwarcia, urlop wymieniony na nadgodziny,
  dzień wolny odebrany z nadgodzin. Jest na liście, podpisany, ale poza sumą
  miesiąca; ujemny (wcześniejsze wyjście na cały dzień) liczy się dodatkowo jako
  nieobecność „odbiór nadgodzin”. To próg, nie pewność — prawdziwe 8 h nadgodzin
  jednego dnia też tu wpadnie.
- **Miesiąc startu modułu zadań** (sierpień 2026, wpisy od 17.) liczy średnią
  i pokrycie tylko z dni, w których moduł już działał.
- **Czas prywatny rozpoznaje projekt po nazwie** (`PRIVATE_PROJECT`). Zmiana nazwy
  projektu „Prywacizna” wyzeruje wskaźnik w nowych raportach.

„Zespół” to sekcja pracownika z chwili generowania (`Users.section`), nie z dnia
wpisu. W raporcie jest każdy czynny pracownik oraz każdy były, który zostawił
w tym miesiącu kartę albo wpis; konta kiosku nie ma.

### Ocena i obserwacje

**Obserwacje** powstają automatycznie (`observe` w `utils/monthlyScore.js`) —
każda reguła to jedno zdanie z konkretną liczbą, w trzech tonach: mocna strona,
do odnotowania, do wyjaśnienia. Nikt ich nie pisze, więc nie mogą rozjechać się
z danymi.

**Ocena ogólna X/10** łączy rachunek z osądem, tym samym wzorem co raporty ręczne:

| Składowa | Waga | Skąd |
|---|---|---|
| Kompetencje techniczne | 30% | kierownik |
| Regularność | 25% | średnia dzienna: ≥8 h → 10; ≥7,5 → 8,5; ≥7 → 7,5; ≥6,5 → 6; ≥6 → 5; niżej 3 |
| Dokumentacja | 15% | kierownik |
| Dyscyplina | 20% | czas prywatny: <2% → 10; <5% → 7,5; <10% → 5; wyżej 4 |
| Inicjatywa / rozwój | 10% | kierownik |

Trzy podoceny, uzasadnienie i rekomendacje wpisuje kierownik w formularzu na dole
raportu; trafiają do osobnej tabeli `MonthlyReviews`, więc przeliczenie migawki ich
nie kasuje. **Bez podocen ocena nie powstaje** — raport pokazuje wtedy „do
uzupełnienia”, a lista „do oceny”. Formularz podpowiada liczby z ostatniej
wcześniejszej oceny tej osoby (tekstu nie przenosi). Gwiazdki w tabeli miesięcy
wynikają z samej średniej dziennej i kierownika nie potrzebują.

### Wykresy

`components/charts.js` — słupki, linie i pierścień bez biblioteki (bloki HTML
i odrobina SVG), z dymkiem po najechaniu. Barwy serii to zmienne `--viz-1…8`
w `styles/globals.css`, osobne dla motywu jasnego i ciemnego, przydzielane po
kolei: kolejność dobrano tak, żeby sąsiednie barwy dało się odróżnić także przy
zaburzeniach widzenia barw. Barwa idzie za projektem przez cały raport; ósmy
i dalsze projekty zlewają się w „pozostałe”. Paleta projektów
(`components/projectColors.js`) tu nie pasuje — ma siedem kluczy na dwadzieścia
kilka projektów.

### Czego ten raport nie wie

Aplikacja nie ma grafiku, wymiaru etatu ani daty zatrudnienia. U osoby na część
etatu albo przyjętej w trakcie miesiąca „dni bez ewidencji” są zawyżone,
a frekwencja zaniżona.

## Odpowiedzialności — `/odpowiedzialnosci`

Kto za co odpowiada i kto go w tym zastępuje. Całość (podgląd i edycja) jest wyłącznie
dla kont z listy `RESPONSIBILITY_EMAILS` w `services/roles.js` — predykat
`canManageResponsibilities`. Pozostali, także inni kierownicy, dostają 404 na stronach
i 403 w API. Lista jest osobna od `MONTHLY_REPORT_EMAILS`, choć dziś zawiera te same
adresy: dostęp do ocen i do podziału obowiązków to dwie różne decyzje.
Zasięg sekcyjny (`services/scope.js`) celowo tu nie działa — to rozpiska całego zespołu.

- **Schemat** (`/odpowiedzialnosci`) — szczyt, kolumny, podgrupy i karty. „Pokaż tematy”
  rozwija na kartach wszystkie tematy z zastępcami, „Zmień układ” pozwala dodawać,
  przestawiać i usuwać karty oraz grupy. Karta bez osoby to wakat. Czynne konto bez
  karty trafia do „Poza schematem”. Grupy nie mają związku z tabelą `Sections`.
- **Osoba** (`/odpowiedzialnosci/[id]`) — rola w skrócie, tematy z opisem i osobą
  zastępującą, lista tematów, w których ta osoba zastępuje innych.
- **Profil pracownika** (`/users/[id]`, własne imię w pasku) — sekcja „Za co odpowiadam”,
  tylko do odczytu i tylko własna.

**Szkic i udostępnienie.** Opis jest szkicem, dopóki na stronie osoby nie zaznaczy się
„Udostępnij ten opis pracownikowi”. Szkic nie opuszcza serwera: pracownik widzi samą
informację, że opisu jeszcze nie ma. Po udostępnieniu każda zmiana jest widoczna od razu.

Temat, którego zastępca ma nieaktywne konto, liczy się jako „bez zastępcy”.

Tabele: `ResponsibilityProfiles`, `Responsibilities`, `OrgGroups`, `OrgCards` (DDL
w `services/responsibilitiesSchema.cjs`, wspólny dla aplikacji i skryptu importu).
`user-delete` kasuje opis i karty razem z kontem, także przy `--scal-z` — opis duplikatu
nie przechodzi na konto docelowe. W cudzych tematach zastępstwo wraca do „nie ustalono”.

### Pierwsze wczytanie

```bash
node scripts/odpowiedzialnosci-import.js data/plik.json            # próba, nic nie zapisuje
node scripts/odpowiedzialnosci-import.js data/plik.json --zapisz
```

Plik opisuje ludzi, więc leży w `data/`, poza repozytorium. Skrypt niczego nie nadpisuje:
pomija osoby, które mają już opis, i schemat, jeśli istnieje. Wszystko wchodzi jako szkic.

### Pensje i umowy

Dostęp ma wyłącznie `SALARY_EMAILS` (`canSeeSalaries` w `services/roles.js`) — osobna lista
od `RESPONSIBILITY_EMAILS`, żeby dopuszczenie kogoś do schematu nie pokazało mu zarobków.
Pozostali dostają 403 w API; pracownik nie widzi nawet własnej pensji.

- **Schemat** — pole „Pokaż pensje i umowy”: obecna pensja, miesiąc ostatniej podwyżki,
  rodzaj umowy i data jej końca. Kwoty są pobierane dopiero po zaznaczeniu, a wybór nie
  jest zapamiętywany: każde wejście zaczyna się bez nich.
- **Osoba** — umowa i cała historia, z dodawaniem, poprawianiem i usuwaniem wpisów.
  **Tu kwoty widać od razu**, także po kliknięciu karty przy odznaczonym polu.

Wpis obowiązuje od swojego miesiąca; przyszły jest „zaplanowany” i nie zmienia obecnej
pensji. Kwoty są miesięczne, w pełnych złotych. Nieznana data końca umowy to
„nieuzupełniona”, a nie „na czas nieokreślony”.

Tabele: `SalaryChanges`, `EmploymentContracts` (`services/salariesSchema.cjs`). `user-delete`
kasuje je razem z kontem, także przy `--scal-z`. Są w każdej kopii bazy, jawnym tekstem.

```bash
node scripts/pensje-import.js data/plik.xlsx --zlecenie a@b.pl,c@d.pl            # próba
node scripts/pensje-import.js data/plik.xlsx --zlecenie a@b.pl,c@d.pl --zapisz
```

Skrypt niczego nie nadpisuje. Arkusz (`/pensje*.xlsx`) jest w `.gitignore`.

## Formaty plików w eksportach

Każdy eksport wydaje ten sam zestaw kolumn w dwóch formatach — wybiera je
parametr `format`, a w interfejsie przełącznik `Format: CSV | Excel` stojący
obok przycisku pobierania.

| Format | Co to jest |
|---|---|
| `csv` (domyślny) | BOM UTF-8, separator `;`, przecinek dziesiętny — polski Excel i LibreOffice otwierają go wprost, bez kreatora importu |
| `xlsx` | arkusz Excela: pogrubiony i zamrożony nagłówek, autofiltr, szerokości kolumn |

Różnica, dla której `xlsx` w ogóle powstał: **liczby są w nim liczbami**.
W CSV każde pole jest tekstem, więc kolumny „Czas [h]”, „Saldo (h)” czy
„Udział %” trzeba przed zsumowaniem przekonwertować. W XLSX arkusz zsumuje je
od razu, z formatem `0,0000` albo `0,00` zależnie od kolumny.

**Daty i godziny zostają tekstem** w formacie ISO (`2026-08-27`, `07:12:00`),
w obu formatach tak samo — reguła [jednego formatu dat](#daty) jest warta
więcej niż filtrowanie po dacie w Excelu, a tekst ISO i tak sortuje się
chronologicznie.

Kod: `utils/csv.js` (składanie CSV plus znacznik `num()` dla komórki liczbowej),
`utils/xlsx.js` (arkusz, zawsze strumieniowo), `utils/report.js` (rozgałęzienie
po formacie — jedyne miejsce, w którym powstaje nazwa pliku).

Domyślne `format=csv` jest po to, żeby stare linki i zakładki dalej działały.
Wartość spoza pary daje `400 bad_format`.

> `xlsx` zależy od pakietu **exceljs**, jedynej ciężkiej zależności w projekcie.
> Jest na liście `externals` w `next.config.js` — razem z `better-sqlite3`,
> choć z innego powodu: ma ponad 20 MB kodu i przepuszczanie go przez webpacka
> przy każdym buildzie kosztuje pamięć, której kontener bez swapu nie ma
> w zapasie. Na serwerze i tak leży w `node_modules`. Wdrożenie tej zmiany
> wymaga `npm ci` — zmienił się `package.json`.

## Instalacja na telefonie

Punktualnik da się dodać do telefonu jako **osobną aplikację**: własna ikona na
ekranie, uruchamianie bez paska adresu i zakładek. To wciąż ta sama strona i ten
sam serwer — zmienia się opakowanie, nie zawartość.

**Android (Chrome):** menu przeglądarki `⋮` → **Zainstaluj aplikację**.
**iPhone (Safari):** **Udostępnij** → **Dodaj do ekranu początkowego**.

Przypomina o tym dyskretny pasek w stopce (`components/installHint.js`), widoczny
wyłącznie na ekranie dotykowym, wyłącznie gdy aplikacja nie jest jeszcze
zainstalowana, i znikający na dobre po zamknięciu krzyżykiem. Bez niego nikt by
tej możliwości nie znalazł: przeglądarka nie mówi o niej głośno, a na iPhonie
instalacja jest schowana pod „Udostępnij”.

Na Androidzie przytrzymanie ikony daje trzy skróty prosto do **zadań**,
**nadgodzin** i **urlopów** (`shortcuts` w manifeście).

### Co trzeba wiedzieć

- **iPhone, logowanie.** Zainstalowana aplikacja ma na iOS własny magazyn
  ciasteczek, osobny od Safari, kopiowany jednorazowo w chwili dodawania do
  ekranu. Praktycznie: zaloguj się w Safari **przed** dodaniem albo zaloguj się
  drugi raz już w aplikacji. Na Androidzie ciasteczka są wspólne i problemu nie ma.
- **iPhone, ustawienia lokalne.** Motyw i przełącznik „grupuj takie same zadania”
  siedzą w `localStorage`, a iOS potrafi go wyczyścić po tygodniu nieużywania.
  Wracają wtedy wartości domyślne — dane w bazie są nietknięte.
- **Aplikacja wznowiona z tła dociąga dane sama.** Wcześniej wracała z ekranem
  sprzed uśpienia i trzeba było odświeżyć ją ręcznie; `/zadania` robi to teraz
  bez pytania (szczegóły w module zadań wyżej). Na pozostałych ekranach — raporty
  i zestawienia czytane z filtrów w adresie — dalej obowiązuje odświeżenie ręczne.
- **Bez zasięgu aplikacja nie działa.** Świadomie nie ma service workera, więc
  nie ma też trybu offline: bez sieci telefon pokaże błąd połączenia. Powód
  w następnym akapicie.
- **Eksporty XLSX i CSV** w trybie pełnoekranowym na iPhonie bywają nieporęczne.
  To narzędzie kierownika — najwygodniej robić je z przeglądarki albo komputera.

### Dlaczego bez service workera

Do instalacji nie jest potrzebny — wystarczy manifest, ikony 192 i 512 px,
`start_url`, `display` i HTTPS; Chrome zdjął ten wymóg dla instalacji z menu
w wersji 108 na telefonach. Tryb offline byłby w tej aplikacji fikcją: każdy
ekran czyta bazę na serwerze, a kolejka zapisów z telefonu musiałaby po fakcie
rozstrzygać reguły, których pilnuje sama baza — jeden biegnący timer na osobę
(UNIQUE INDEX), zakaz nachodzenia wpisów, okno edycji „dziś i wczoraj”. Efektem
byłby albo cicho zgubiony czas pracy, albo dopisany podwójnie. Service worker
dołożyłby za to własny cykl życia i klasyczny błąd „ludzie widzą starą wersję po
wdrożeniu”, na serwerze, który już raz przestał odbierać połączenia.

Jedyna cena tej decyzji jest widoczna w interfejsie: jednoklikowy przycisk
„Zainstaluj” wymaga zdarzenia `beforeinstallprompt`, a Chrome wystawia je nadal
tylko stronom z service workerem. Dlatego pasek podaje **instrukcję**, a przycisk
pojawia się sam, jeśli przeglądarka mimo wszystko to zdarzenie poda.

## System wizualny

Wygląd aplikacji jest jeden i nazywa się **„tablica odjazdów”**. Punkt odniesienia
to dworcowa tablica i zegar stacyjny: sygnalizacja czytelna z drugiego końca
pomieszczenia, włosowe linie zamiast ramek, wszystkie liczby monospace, jeden
kolor sygnałowy. Wynika to wprost z tego, jak aplikacja jest używana — kiosk
dotykowy w hali ogląda się z dystansu, a raport kierownika czyta się z bliska.

### Zasada, która trzyma to w ryzach

**Bursztyn znaczy „teraz”.** Biegnący timer, pracujący kafelek na kiosku, wiersz
w „Teraz w toku”, licznik przekraczający osiem godzin, wpis domknięty
automatycznie. Nigdzie indziej. Jedyny wyjątek to belka w znaku firmowym.
Wszystko poza tym jest ciche: promienie 3 px, cienie ledwie obecne, żadnych
gradientów, jedna animacja w całej aplikacji (pulsujący punkt), wyłączana przez
`prefers-reduced-motion`.

Do tego rozróżnienie kształtem: **okrągły punkt = stan na żywo**
(`components/liveDot.js`), **kwadrat = kolor projektu** (`ProjectMark`
w `components/projectColors.js`). Bez tego projekt o kolorze `amber` udawałby
biegnący timer.

### Motyw jasny i ciemny

Przełącznik stoi w pasku stacyjnym, na każdej stronie i dla każdej roli, łącznie
z kioskiem: to ustawienie wyglądu, nie konta — nie ma czego przestawić na cudzą
szkodę, a kiosk stoi w konkretnym pomieszczeniu i bywa, że trzeba mu po prostu
przygasić ekran. Na ekranach węższych niż 640 px przenosi się do rozwijanego
menu, bo w jednym rzędzie nie mieści się razem ze znakiem, zegarem i hamburgerem.
Trzy stany:

| Ikona | Znaczenie |
|---|---|
| ☀ | jasny na stałe, niezależnie od systemu |
| ☾ | ciemny na stałe, niezależnie od systemu |
| ◐ | auto — idzie za ustawieniem systemu i reaguje na jego zmianę bez odświeżania |

Wybór siedzi w `localStorage` pod kluczem `theme`, **nie w bazie**: kiosk to konto
współdzielone, więc ustawienie per konto zmieniałoby motyw wszystkim naraz. Brak
wpisu znaczy „auto”. Konsekwencja: na nowym urządzeniu albo po wyczyszczeniu
danych przeglądarki trzeba wybrać ponownie.

Klasę `dark` na `<html>` ustawia blokujący skrypt w `pages/_document.js`, przed
pierwszym malowaniem strony — gdyby robił to dopiero React, przy każdym wejściu
mignęłoby białe tło.

### Kolory — dla nowych ekranów

Kolory idą **wyłącznie przez nazwy semantyczne** zdefiniowane w
`tailwind.config.js` i podpięte pod zmienne CSS w `styles/globals.css`. W kodzie
stron nie ma ani jednej klasy z palety Tailwinda i ani jednego wariantu `dark:`
(wyjątkiem jest `components/projectColors.js`, gdzie pełne nazwy klas są wymuszone
przez skaner Tailwinda — patrz komentarz w pliku).

Neutrale:

| Token | Do czego |
|---|---|
| `bg-page` | tło strony (ustawione na `body`, rzadko potrzebne wprost) |
| `bg-surface` | płyty, pola, wiersze |
| `bg-raised` | tła wyróżnione — formularze, paski postępu, nagłówki płyt |
| `text-body` | tekst główny |
| `text-muted` | tekst drugoplanowy — nazwy projektów, godziny, podpisy |
| `text-faint` | tekst wygaszony — „(bez opisu)” |
| `border-line` | zwykłe ramki |
| `border-line-strong` | ramki pól formularza |
| `border-line-subtle` | separatory wierszy |

Kolory znaczeniowe występują w czterech odmianach każdy:

| Rodzina | Znaczenie |
|---|---|
| `accent` | działanie główne, linki, aktywna pozycja menu |
| `signal` | **wyłącznie stan „teraz”** i ostrzeżenia |
| `ok` | zatwierdzone, saldo dodatnie, pełna dniówka |
| `danger` | odrzucone, saldo ujemne, błąd |

| Odmiana | Do czego |
|---|---|
| `X` | sam kolor: wypełnienia przycisków, kropki, ramki, duże liczby |
| `X-ink` | tekst kładziony NA `X` |
| `X-soft` | przygaszone tło pod baner, chip, wyróżniony wiersz |
| `X-strong` | tekst drobny — na tle strony i na tle `X-soft` |

Rozdział `X` od `X-strong` jest liczbowy, nie estetyczny: bursztyn o kontraście
wystarczającym dla ramki i dwuipółcentymetrowego licznika nie dociąga do 4,5:1
przy dwunastopunktowym podpisie. Piszemy `text-signal-strong` dla tekstu,
`bg-signal` dla płyty.

### Typografia

| Rola | Krój |
|---|---|
| nagłówki, etykiety, statusy — wersaliki z `tracking-signage` | **Archivo** 600–700 |
| tekst | **Archivo** 400–500 |
| **każda liczba** — zegar, czasy trwania, godziny, salda, kolumny | **IBM Plex Mono** |

Oba kroje leżą w `public/fonts` jako `woff2` i są podpięte przez `@font-face`
w `styles/globals.css`. **Podzbiór `latin-ext` jest obowiązkowy** — bez niego nie
ma polskich znaków. Nie ma tu `next/font` ani zapytań do Google:
kiosk i telefony w hali bywają na słabym łączu, a produkcja stoi na Mikrusie.
Archivo jest krojem zmiennym, więc cała oś wagi 400–700 mieści się w jednym pliku
na podzbiór.

Podmiana kroju to podmiana plików w `public/fonts`, deklaracji `@font-face`
i `fontFamily` w `tailwind.config.js` — nic więcej nie zna nazw krojów.

### Daty

**Data, którą się CZYTA JAKO DANĄ, ma postać `RRRR-MM-DD`; znacznik z godziną —
`RRRR-MM-DD GG:MM`.** W kodzie: `formatDate`, `formatDateTime` i `formatDateRange`
z `utils/index.js`. Nowy wiersz tabeli, nowa kolumna eksportu i nowa treść
powiadomienia nie wołają `dayjs(...).format(...)` — od tego są te trzy funkcje.

Wcześniej ta sama data wyglądała na pięć sposobów naraz: `14.08.26` w raporcie
zadań, `14.08.2026` w urlopach i `2026-08-14` w eksporcie CSV. Porównanie wydruku
z ekranem wymagało tłumaczenia jednego na drugie, a dwucyfrowy rok dokładał
pytanie, czy `14.08.26` to nie rok 2014.

Format ISO wygrał z trzech powodów: dzień nigdy nie myli się z miesiącem, sortuje
się leksykograficznie i jest **dokładnie tym samym kształtem**, w którym daty
siedzą w bazie (`Absences.dateFrom`, `Overtime.data`, `TaskEntries.data`) i we
wszystkich eksportach — także w XLSX, gdzie data zostaje TEKSTEM zamiast pójść
jako numer seryjny Excela (zob. [Formaty plików](#formaty-plików)).
To samo dotyczy treści powiadomień — mailowych
i czatowych: mail o zatwierdzonym urlopie ma dać się zestawić z wierszem arkusza
bez przeliczania w głowie.

#### Pięć miejsc z datą słowną

Reguła dotyczy daty w roli DANEJ. Jest pięć napisów, które daną nie są — nikt ich
nie przepisuje, nie sortuje ani nie porównuje z arkuszem. Odpowiadają na pytanie
„który to dzień", rzucone kątem oka, i dlatego zostają po polsku:

| Miejsce | Postać | Dlaczego |
|---|---|---|
| zegar w pasku (`components/stationClock.js`) | `śr, 26.08` / `środa, 26 sierpnia` | pasek czyta się kątem oka, żeby wiedzieć, jaki dziś dzień |
| nagłówek tablicy kiosku (`services/sectionBoard.js`) | `środa, 26 sierpnia 2026` | napis oglądany z drugiego końca hali; ma potwierdzić, że tablica pokazuje dziś |
| kafelek nieobecności (`components/card.js`) | `do 28.08` | dopisek w jednej linii podpisu na kafelku, obok reszty tekstu |
| nagłówki grup dni w zadaniach (`pages/zadania/index.js`) | `Dziś`, `Wczoraj`, `wtorek, 18 sierpnia` | nagłówek grupy, do odnalezienia się na własnej liście; w wierszach stoją godziny, nie daty — od zestawiania dat jest raport kierownika |
| wybór dnia na `/urlopy/stan` (`components/dayNav.js`) | `czwartek, 17 września 2026` | potwierdzenie, który dzień pokazuje ekran; obok, w polu daty, stoi to samo jako `RRRR-MM-DD` do czytania jako dana |

Wspólny mianownik: **wszystkie pięć to ekrany „na rzut oka", a nie tabele.**
`środa` odpowiada na pytanie od razu, `2026-08-26` wymaga policzenia. Wszędzie
indziej — w każdej tabeli, w każdym eksporcie, w każdym powiadomieniu i w każdym
komunikacie walidacji — obowiązuje `RRRR-MM-DD`.

`utils/index.js` jest właściwym miejscem dla tych funkcji, bo potrzebują ich OBIE
strony: przeglądarka do tabel i serwer do treści maili. Ten moduł nie dotyka bazy,
więc wolno go zaimportować i tam, i tam — jak `TASK_QUERY_MAX` czy `TIME_LIST_LIMIT`.

### Komponenty

Nowy ekran składa się z `components/ui/`, nie z klas pisanych na miejscu:

| Zamiast | Użyj |
|---|---|
| przycisku z klasami tła i stanu `disabled` | `Button` (`primary`/`secondary`/`ghost`/`danger`/`signal`), `IconButton` |
| pola z etykietą | `Field` + `Input` / `Select` / `Textarea` |
| `<table>` z klasami w każdej komórce | `TableWrap`, `Table`, `Th`, `Td`, `Tr`, `Num` |
| karty albo panelu | `Plate`, `PlateHeader` |
| kolorowego akapitu z komunikatem | `Alert` (`danger`/`ok`/`warn`/`info`) |
| chipa ze statusem | `Badge` |
| kafla z liczbą | `Stat` |
| `<h1>` z opisem strony | `PageHeader` |
| „brak danych” | `EmptyState` |
| podzakładek pod jedną pozycją paska (dwie strony jednej pracy) | `TabNav`, opcjonalnie z licznikiem (`count`); listę pozycji trzyma jeden plik. Używa go `components/requestTabs.js` — zakładki **Urlopy \| Nadgodziny** pozycji „Wnioski” |
| emoji jako ikony | `components/ui/icons.js` |

Powłokę daje `BaseLayout` (strażnik sesji) → `AppShell` (pasek, kontener, stopka).
Szerokość strony ustawia się propsem: `<BaseLayout width="narrow">` dla
formularzy, `"wide"` dla raportów, `"full"` dla kiosku, domyślnie `"page"`.
Ekrany sprzed zalogowania używają `AuthLayout`.

**`"full"` należy wyłącznie do kiosku** (`/time/[id]`) — tam treść ogląda się
z drugiego końca hali. Kontener `max-w-none` jest szerszy od paska stacyjnego
i stopki, które stoją w `max-w-wide`, więc każdy inny ekran dostaje na nim
widoczny rozjazd krawędzi. Panel kierownika, choćby z szeroką tabelą, bierze
`"wide"`.

Pozycje menu buduje `navItems` w `components/stationRail.js` — widoczność idzie
przez predykaty z `services/roles.js`, a nie przez ręczne porównania ról. Pełny
pasek pokazuje się od **1280 px**; niżej pozycje chowają się pod przycisk menu,
bo nie mieszczą się obok zegara i konta. Dodając kolejną pozycję sprawdź pasek
na 1280 px — to tam kończy się miejsce.

Kierownik widzi pasek w **dwóch podpisanych grupach** (od października 2026):

| Grupa | W pasku | Pod przyciskiem menu |
| --- | --- | --- |
| **Moje** — własny czas i własne wnioski | Zadania, Nadgodziny, Urlopy | Moja sekcja, Filtr GAM |
| **Zespół** — cudze dane i decyzje | Dziś, Wnioski, Raport zadań | Projekty, Karty czasu, Podsumowania, Odpowiedzialności (dwa ostatnie tylko dla imiennych kont) |

Wcześniej wszystko stało w jednym rzędzie na przemian, a wnioski pracowników
miały dwie pozycje o mylących nazwach: „Wnioski” (tylko nadgodziny)
i „Nieobecności” (wnioski urlopowe). Teraz jest **jedna pozycja „Wnioski”**
z zakładkami Urlopy | Nadgodziny i **licznikiem** wniosków czekających na
decyzję. Licznik czyta `/api/pending` (`services/pendingCounts.js`, dwa `COUNT`
po indeksie statusu) co minutę, wyłącznie u kierownika; po każdej decyzji
strona unieważnia go przez `mutate(PENDING_KEY)` — klucz i interwał siedzą
w `utils/live.js`. Pracownik i kiosk nie mają pozycji zespołowych, więc
podpisy grup się u nich nie pokazują i nie pytają o licznik.

Sześć pozycji pierwszoplanowych mieści się z zapasem, ale następny ekran
istniejącego modułu powinien wejść jako PODZAKŁADKA (`TabNav`), nie jako kolejna
pozycja paska.

Uwaga na `@tailwindcss/forms`: plugin twardo maluje pola na biało selektorami
atrybutowymi (`[type='text']`), które wygrywają specyficznością z gołym `input`.
Nadpisanie w `globals.css` przepisuje jego listę selektorów i musi taka zostać.
Druga pułapka stamtąd: pole jest domyślnie `w-full`, więc wąskie pole trzeba
wymusić przez `!w-24` — sam `w-24` przegrywa, bo o zwycięzcy decyduje kolejność
reguł w arkuszu, nie kolejność w atrybucie `class`.

## Migracja kont z Airtable (jednorazowo)

Skrypt przenosi **tylko tabelę `Users`** z bazy `AIRTABLE_BASE` do SQLite.
Historia `Times` nie jest migrowana. Czyta przez REST API Airtable
(nie wymaga pakietu `airtable`), z pełną paginacją.

```bash
node scripts/migrateFromAirtable.js --dry-run   # podgląd, bez zapisu
node scripts/migrateFromAirtable.js             # właściwa migracja
# albo: npm run migrate:airtable -- --dry-run
```

Wymaga w `.env.local`: `AIRTABLE_API_KEY`, `AIRTABLE_BASE`. Skrypt **przerwie
się, jeśli tabela `Users` nie jest pusta** (ochrona przed dublowaniem).
Rekordy bez hasła lub ze zdublowanym e-mailem są pomijane i raportowane.
Zachowuje numerację kont (`fields.ID` → `Users.id`).
