// Role w systemie: 'user' | 'editor' | 'manager'.
//
//  user    — pracownik: własny czas pracy, własne nadgodziny.
//  editor  — obsługa kart czasu sekcji (klikanie statusów) na wspólnym ekranie.
//  manager — kierownik: zatwierdza i odrzuca wnioski o nadgodziny,
//            widzi salda wszystkich pracowników. Ma też dostęp do eksportu.
//
// Rolę nadaje się z linii poleceń: npm run admin -- role <email|id> manager
// Rola jest czytana z bazy przy każdym żądaniu (services/session.js), więc
// zmiana działa od razu, bez przelogowania.

export const ROLES = ["user", "editor", "manager"];

// Zatwierdzanie/odrzucanie wniosków o nadgodziny.
export const canApproveOvertime = (role) => role === "manager";

// Klikanie kafelków z licznikiem czasu (zapis do tabeli Times) — WYŁĄCZNIE
// `editor`, czyli wspólne stanowisko z ekranem dotykowym, przy którym
// pracownicy odbijają wejście i wyjście. Kierownik kafelki tylko ogląda:
// czas pracy ma odbijać ten sam sprzęt co wszystkim, a nie własna przeglądarka.
export const canPunchCards = (role) => role === "editor";

// Eksport czasów pracy — wyłącznie kierownik. Kiosk stoi na widoku publicznym,
// więc nie może dawać nikomu pobrania listy z całej sekcji. Przycisk siedzi
// na stronie korekty kart (/time/zarzadzaj), która wisi na canEditTimes —
// dlatego oba predykaty sprawdza się tam osobno.
export const canExportTimes = (role) => role === "manager";

// Korekta kart czasu w tabeli Times: poprawa godzin, dopisanie zapomnianej karty
// i usunięcie wpisu odbitego przez pomyłkę.
//
// Świadomie OSOBNO od canPunchCards, choć obie prowadzą do tej samej tabeli.
// Tamto opisuje kiosk klikający kafelki w bieżącej dobie i należy WYŁĄCZNIE do
// wspólnego ekranu w hali. To jest narzędzie do naprawiania ewidencji po fakcie,
// z podpisem pod zmianą, i należy wyłącznie do kierownika. Jeden predykat na obie
// rzeczy znaczyłby, że kiosk stojący w miejscu publicznym może przepisać komuś
// dniówkę sprzed miesiąca.
export const canEditTimes = (role) => role === "manager";

// "Personel" — kto w ogóle ogląda cudze dane w swojej sekcji (kafelki sekcji).
// Uwaga: to NIE jest uprawnienie do zmiany czegokolwiek ani do eksportu —
// od tego są canPunchCards i canExportTimes.
export const isStaff = (role) => role === "editor" || role === "manager";

// --- Moduł zadań (projekty + raportowanie czasu) ---------------------------

// Raportowanie własnych zadań: każdy zalogowany CZŁOWIEK, ale nie kiosk.
// Konto `editor` jest współdzielone przez całą sekcję — nie wiadomo, kto przy
// nim stoi, więc jego wpis nie miałby właściciela. To odwrotność canPunchCards:
// kartę czasu odbija się na wspólnym sprzęcie, a zadania raportuje się u siebie.
export const canTrackTasks = (role) => role === "user" || role === "manager";

// Słownik projektów: zakładanie, zmiana nazwy, archiwizacja. Świadomie w webie,
// a nie w scripts/admin.js — inaczej dodanie projektu wymagałoby wejścia na
// serwer, dokładnie tak jak przed powstaniem tabeli Sections.
export const canManageProjects = (role) => role === "manager";

// Oglądanie i korygowanie cudzych wpisów. Sama rola nie wystarcza — zasięg
// sekcyjny nakłada dodatkowo services/scope.js.
export const canSeeTeamTasks = (role) => role === "manager";

// Miesięczne podsumowania pracowników (/zadania/podsumowanie). Osobny predykat,
// bo ekran zestawia zadania z kartami czasu i nieobecnościami — żaden z trzech
// modułów nie jest tu "właścicielem". Zasięg sekcyjny nakłada services/scope.js.
//
// Poza rolą — imienna lista kont. Raport zawiera ocenę pracownika i notatki
// kierownika, a nie każdy kierownik sekcji ma je oglądać. Adres pochodzi
// z bazy (services/session.js), nie z ciasteczka, więc zmiana adresu konta
// albo odebranie roli działa od razu. Dopisanie osoby = zmiana tej listy.
export const MONTHLY_REPORT_EMAILS = new Set([
  "michal.sypniewski@forcom.com.pl",
  "robert.szczepanski@forcom.com.pl",
]);

/** @param {{role?: string, email?: string}|null|undefined} user token z getActiveToken albo session.user */
export const canSeeMonthlyReports = (user) =>
  user?.role === "manager" && MONTHLY_REPORT_EMAILS.has(String(user?.email ?? "").trim().toLowerCase());

// Matryca odpowiedzialności całego zespołu (/odpowiedzialnosci) — podgląd i edycja.
// Na razie dwa imienne konta. Osobna lista, choć dziś taka sama jak wyżej: dostęp
// do ocen i do podziału obowiązków to dwie różne decyzje i rozszerzenie jednej
// nie może po cichu otworzyć drugiej. Własny, udostępniony opis pracownik widzi
// na swoim profilu i tego predykatu nie potrzebuje.
export const RESPONSIBILITY_EMAILS = new Set([
  "michal.sypniewski@forcom.com.pl",
  "robert.szczepanski@forcom.com.pl",
]);

/** @param {{role?: string, email?: string}|null|undefined} user token z getActiveToken albo session.user */
export const canManageResponsibilities = (user) =>
  user?.role === "manager" && RESPONSIBILITY_EMAILS.has(String(user?.email ?? "").trim().toLowerCase());

// Pensje i umowy na tym samym schemacie. Trzecia osobna lista, i to najważniejszy
// powód, żeby ich nie łączyć: dopuszczenie kogoś do podziału obowiązków nie może
// przy okazji pokazać mu zarobków całego zespołu.
export const SALARY_EMAILS = new Set([
  "michal.sypniewski@forcom.com.pl",
  "robert.szczepanski@forcom.com.pl",
]);

/** @param {{role?: string, email?: string}|null|undefined} user token z getActiveToken albo session.user */
export const canSeeSalaries = (user) =>
  user?.role === "manager" && SALARY_EMAILS.has(String(user?.email ?? "").trim().toLowerCase());

// Eksport wpisów — jak przy czasach pracy, wyłącznie kierownik.
export const canExportTasks = (role) => role === "manager";

// Okno "dziś i wczoraj" (services/workday.js) wiąże PRACOWNIKA — kierownika nie,
// także na WŁASNYCH wpisach. Wcześniej zdjęcie okna wisiało na warunku "to cudzy
// wpis", nie na roli, i wychodziła z tego reguła bez sensu: kierownik naprawiał
// cudzy błąd sprzed tygodnia, ale własnego już nie sięgał. Skoro odpowiada za
// poprawność ewidencji całej sekcji, to tym bardziej za swoją.
export const boundByEditWindow = (role) => !canSeeTeamTasks(role);

// Akceptowanie urlopów i wpisywanie nieobecności za pracownika (L4, urlop
// zgłoszony telefonicznie) oraz przydzielanie dni z puli.
//
// Osobna nazwa, choć reguła jest ta sama co przy nadgodzinach: strony urlopowe
// nie mają powoływać się na predykat o nazwie "overtime", bo pierwsza zmiana
// zasad w jednym z modułów kazałaby zgadywać, którego z nich dotyczy.
export const canApproveLeave = (role) => role === "manager";

// Stan procesu (/api/health): pamięć, opóźnienie pętli zdarzeń, liczniki
// limitera logowania. Nie zawiera danych osobowych, ale opisuje instalację,
// więc nie jest dla kiosku ani dla każdego pracownika.
export const canSeeHealth = (role) => role === "manager";

// Kto może zobaczyć cudze salda urlopowe i eksport nieobecności.
export const canExportLeave = (role) => role === "manager";
