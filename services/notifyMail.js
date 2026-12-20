import dayjs from "dayjs";
import "dayjs/locale/pl";
import db from "./db";
import { sendMail, appUrl, mailEnabled } from "./mailer";
import { absenceKindLabel, requiresCertificate } from "./absenceKinds";
import { kindLabel, signedMinutes } from "./overtimeKinds";
import getOvertimeBalance from "./getOvertimeBalance";
import { appTime } from "./workday";
import {
  EMPTY_MANAGER_MIN,
  EMPTY_CLOSE_MIN,
  EMPTY_DESCRIPTION,
  EMPTY_PROJECT_NAME,
} from "../utils/emptyTimer";
import { formatMinutes, formatDuration, formatDate, formatDateRange, formatCardSpan, hhmm } from "../utils";

dayjs.locale("pl");

// Treści powiadomień mailowych i lista adresatów.
//
// Reguła adresowania: wiadomość dostaje PRACOWNIK, którego sprawa dotyczy (To),
// oraz KOMPLET kierowników jego sekcji (Cc). Nie jeden kierownik, nie ten, który
// akurat kliknął — cała grupa przypisana do sekcji w tabeli ManagerSections, bo
// zastępstwo w czasie urlopu jest normalną sytuacją, a wiadomość wysłana do
// jednej osoby przepada razem z jej nieobecnością.
//
// JEDEN WYJĄTEK: powiadomienia "jest coś do rozpatrzenia" idą WYŁĄCZNIE do
// kierowników. Adresatem jest tam osoba, która ma coś ZROBIĆ, a pracownik przed
// sekundą sam kliknął "złóż wniosek" i potwierdzenia nie potrzebuje.
//
// Rozdział wobec services/notifyGChat.js jest celowy: tam idzie sygnał "jest
// nowy wniosek do rozpatrzenia" na wspólny czat, tutaj — imienna informacja
// o rozstrzygnięciu albo o brakującym odbiciu. Dwa różne kanały, dwie różne
// role, żaden nie zastępuje drugiego.

const stmtSectionManagers = db.prepare(`
  SELECT DISTINCT u.email
    FROM ManagerSections ms
    JOIN Users u ON u.id = ms.managerID
   WHERE ms.section = @section
     AND u.isActive = 1
     AND u.role = 'manager'
     AND u.email IS NOT NULL
     AND TRIM(u.email) <> ''`);

const stmtUserEmail = db.prepare(`SELECT email FROM Users WHERE id = ? AND isActive = 1`);

/** @returns {string[]} adresy wszystkich kierowników obsługujących sekcję */
const sectionManagers = (section) =>
  section ? stmtSectionManagers.all({ section }).map((r) => r.email) : [];

const userEmail = (userID) => stmtUserEmail.get(Number(userID))?.email || null;

/**
 * Adresaci jednego powiadomienia.
 *
 * Kierownik będący JEDNOCZEŚNIE bohaterem sprawy (a kierownik też odbija kartę
 * i też bierze urlop) wypada z kopii — inaczej dostałby tę samą wiadomość dwa
 * razy, raz w To i raz w Cc.
 */
const recipients = (ownerID, section) => {
  const to = userEmail(ownerID);
  const cc = sectionManagers(section).filter((email) => email !== to);
  return { to: to ? [to] : [], cc };
};

/**
 * Adresaci powiadomienia "do rozpatrzenia": sami kierownicy sekcji, w polu To.
 *
 * Kierownik, który jest autorem wniosku (bierze urlop jak każdy), zostaje na
 * liście świadomie — wniosek i tak musi rozpatrzyć ktoś, a przy jednoosobowej
 * sekcji usunięcie go z adresatów znaczyłoby, że nie dowie się nikt.
 */
const managersOf = (section) => ({ to: sectionManagers(section), cc: [] });

// --- składanie treści -------------------------------------------------------

const esc = (value) =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");

/**
 * Wiersze tekstu → para {text, html}.
 *
 * Piszemy OBIE wersje, a nie sam HTML: klient pocztowy z wyłączonym HTML-em
 * i podgląd powiadomienia na telefonie pokazują wtedy zdanie do przeczytania,
 * a nie znaczniki. Format jest z założenia prymitywny — akapit na wiersz,
 * pogrubienie wyłącznie tam, gdzie wiersz zaczyna się od etykiety.
 *
 * Wiersz `null` to odstęp; wiersz w kształcie ["etykieta", "wartość"] rozdziela
 * się na pogrubioną etykietę i wartość.
 */
const compose = (lines) => {
  const text = lines
    .map((line) => {
      if (line === null) return "";
      if (Array.isArray(line)) return `${line[0]}: ${line[1]}`;
      return line;
    })
    .join("\n");

  const html = lines
    .map((line) => {
      if (line === null) return "";
      if (Array.isArray(line)) {
        return `<p style="margin:0 0 4px"><strong>${esc(line[0])}:</strong> ${esc(line[1])}</p>`;
      }
      return `<p style="margin:0 0 10px">${esc(line)}</p>`;
    })
    .filter(Boolean)
    .join("\n");

  return {
    text,
    html: `<div style="font-family:system-ui,-apple-system,Segoe UI,sans-serif;font-size:14px;line-height:1.5;color:#1a1a1a">${html}</div>`,
  };
};

/** Wiersz z odnośnikiem do aplikacji — pomijany, gdy NEXTAUTH_URL nie jest ustawione. */
const linkLine = (path, label) => {
  const url = appUrl(path);
  return url ? `${label}: ${url}` : null;
};

const dzien = formatDate;
// Dwa różne kształty godzin i dwie różne funkcje — celowo bez wspólnej nazwy.
// Karty czasu (Times) mają ISO z offsetem i trzeba je przeliczyć na strefę
// aplikacji (proces na Mikrusie chodzi w UTC). Wpisy zadań (TaskEntries) są już
// czasem lokalnym bez offsetu i wystarczy je wyciąć — patrz services/workday.js.
const godzinaKarty = (stamp) => appTime(stamp, "HH:mm");
const godzinaZadania = hhmm;

/**
 * Zdanie dla rodzajów nieobecności, przy których zgoda w Punktualniku to dopiero
 * połowa sprawy (services/absenceKinds.js, flaga requiresCertificate).
 *
 * Dziś dotyczy wyłącznie oddania krwi i dlatego mówi wprost o stacji
 * krwiodawstwa: komunikat "dostarcz odpowiedni dokument" jest tak ogólny, że
 * nikt się nim nie przejmie. Gdyby flagę dostał kiedyś drugi rodzaj, to zdanie
 * rozdzieli się na dwa — nie odwrotnie.
 */
const CERTIFICATE_NOTE =
  "WAŻNE: zaświadczenie ze stacji krwiodawstwa dostarcz do działu kadr jak najszybciej. " +
  "Bez niego nieobecność nie zostanie rozliczona.";

// --- 1. brak odbicia wyjścia ------------------------------------------------

/**
 * Karta domknięta automatycznie o 3:00 (services/closeOpenCards.js).
 *
 * Wiadomość mówi WPROST, że wpisana liczba jest domyślna, a nie zmierzona —
 * inaczej pracownik zobaczy w ewidencji równe osiem godzin, uzna sprawę za
 * załatwioną i błąd pojedzie do kadr.
 */
export const notifyMissingPunchOut = async (card) => {
  const { to, cc } = recipients(card.userID, card.section);

  const body = compose([
    `Nie odbito wyjścia z pracy — kartę domknął system.`,
    null,
    ["Pracownik", `${card.name} ${card.surname}`],
    ["Dzień", dzien(card.data)],
    ["Wejście", godzinaKarty(card.startTime)],
    ["Wpisane wyjście", `${godzinaKarty(card.endTime)} (domyślne, osiem godzin od wejścia)`],
    ["Zapisany czas", card.totalWorkTime],
    null,
    `Ta godzina wyjścia jest ZAŁOŻONA, nie zmierzona. Jeśli dniówka wyglądała inaczej, zgłoś to kierownikowi — poprawka zajmuje chwilę i zostaje podpisana.`,
    linkLine("/time/zarzadzaj", "Korekta kart (kierownik)"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: brak odbicia wyjścia — ${formatDate(card.data)}`,
    kind: "brak-odbicia",
    ...body,
  });
};

// --- 2. niezakończone zadanie ----------------------------------------------

export const notifyUnfinishedTask = async (entry) => {
  const { to, cc } = recipients(entry.userID, entry.section);

  const body = compose([
    `Zadanie zostało niezakończone — timer domknął system.`,
    null,
    ["Pracownik", `${entry.userName} ${entry.userSurname}`],
    ["Dzień", dzien(entry.data)],
    ["Projekt", entry.projectName || "(nie wskazano)"],
    ["Opis", entry.description || "(pusty)"],
    ["Start", godzinaZadania(entry.startedAt)],
    ["Domknięcie", `${godzinaZadania(entry.endedAt)} — granica doby roboczej`],
    ["Zapisany wymiar", formatDuration(entry.seconds)],
    null,
    `Wpis jest oznaczony jako domknięty automatycznie i czeka na sprawdzenie. Popraw wymiar u siebie w zadaniach — edycja zdejmuje ten znacznik.`,
    linkLine("/zadania", "Moje zadania"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: niezakończone zadanie — ${formatDate(entry.data)}`,
    kind: "niezakonczone-zadanie",
    ...body,
  });
};

// --- 2a. pusty timer ----------------------------------------------------------

/**
 * Timer biegnie EMPTY_MANAGER_MIN minut bez opisu i bez projektu
 * (services/emptyTimerJob.js). Pracownik widział już baner w aplikacji; ten mail
 * jest drugim przypomnieniem i zarazem sygnałem dla kierowników sekcji.
 *
 * Godzinę zamknięcia podajemy wprost — "za 10 minut" w skrzynce przeczytanej
 * po kwadransie byłoby nieprawdą.
 */
export const notifyEmptyTimer = async (entry) => {
  const { to, cc } = recipients(entry.userID, entry.section);
  const closesAt = dayjs(entry.startedAt).add(EMPTY_CLOSE_MIN, "minute").format("YYYY-MM-DD HH:mm:ss");

  const body = compose([
    `Timer biegnie od ${EMPTY_MANAGER_MIN} minut bez opisu i bez projektu.`,
    null,
    ["Pracownik", `${entry.userName} ${entry.userSurname}`],
    ["Dzień", dzien(entry.data)],
    ["Start", godzinaZadania(entry.startedAt)],
    ["Zamknięcie", `${godzinaZadania(closesAt)}, jeśli nic się nie zmieni`],
    null,
    `Uzupełnij opis albo projekt w pasku timera. Inaczej o ${godzinaZadania(closesAt)} wpis zostanie zamknięty z opisem „${EMPTY_DESCRIPTION}” w projekcie „${EMPTY_PROJECT_NAME}” i trzeba będzie go poprawić albo usunąć ręcznie.`,
    linkLine("/zadania", "Moje zadania"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: timer bez opisu — ${entry.userName} ${entry.userSurname}`,
    kind: "pusty-timer",
    ...body,
  });
};

// --- 2b. nowy klucz API --------------------------------------------------------

/**
 * Sygnał dla właściciela, że na jego koncie powstał klucz. Klucz daje dostęp bez
 * hasła, więc jeśli to nie on go tworzył, ta wiadomość jest jedyną szansą, żeby się
 * o tym dowiedział. Treść NIGDY nie zawiera samego klucza, tylko prefiks.
 * Do wiadomości nie idzie kopia dla kierowników: to sprawa konta, nie ewidencji.
 */
export const notifyApiKeyCreated = async (key, userID) => {
  const to = userEmail(userID);

  const body = compose([
    `Na Twoim koncie w Punktualniku utworzono klucz API.`,
    null,
    ["Nazwa", key.name],
    ["Początek klucza", `${key.prefix}…`],
    ["Uprawnienia", key.scopes.join(", ")],
    ["Ważny do", key.expiresAt.slice(0, 10)],
    null,
    `Jeśli to nie Ty, zmień hasło. Zmiana hasła unieważnia wszystkie klucze konta i wszystkie inne sesje.`,
    linkLine("/users/klucze-api", "Klucze API"),
  ]);

  return sendMail({
    to: to ? [to] : [],
    cc: [],
    subject: `Punktualnik: nowy klucz API — ${key.name}`,
    kind: "klucz-api",
    ...body,
  });
};

// --- 3. zatwierdzony urlop --------------------------------------------------

/**
 * Wołane po zatwierdzeniu. Odrzucenie ma własną wiadomość (notifyAbsenceRejected
 * niżej); anulowanie i cofnięcie zostają poza tym kanałem.
 *
 * Przypomnienie o Comarchu jest tu SEDNEM wiadomości, nie dopiskiem: Punktualnik
 * nie rozmawia z systemem kadrowym, więc zatwierdzony tutaj urlop nadal nie
 * istnieje formalnie, dopóki pracownik nie wypisze go tam osobno.
 */
export const notifyAbsenceApproved = async (absence, user) => {
  const { to, cc } = recipients(absence.userID, user?.section);

  const zakres = formatDateRange(absence.dateFrom, absence.dateTo);

  const body = compose([
    `Wniosek urlopowy został zatwierdzony.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${absence.userID}`],
    ["Rodzaj", absenceKindLabel(absence.kind)],
    ["Termin", zakres],
    ["Dni roboczych", String(absence.workDays)],
    ...(absence.decidedByName ? [["Zatwierdził", absence.decidedByName]] : []),
    ...(absence.decisionNote ? [["Uwagi", absence.decisionNote]] : []),
    null,
    // Zdanie zamiast, nie obok: oddanie krwi NIE jest urlopem, więc odsyłanie
    // do Comarcha byłoby myleniem pracownika dwoma obowiązkami naraz. Rozliczy
    // to dział kadr — na podstawie zaświadczenia, o które prosimy tu wprost.
    requiresCertificate(absence.kind)
      ? CERTIFICATE_NOTE
      : `UWAGA: urlop trzeba dodatkowo wypisać w systemie Comarch. Zgoda w Punktualniku nie przenosi się tam sama — bez wpisu w Comarchu urlop nie jest rozliczony.`,
    linkLine("/urlopy", "Moje wnioski"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: urlop zatwierdzony — ${zakres}`,
    kind: "urlop-zatwierdzony",
    ...body,
  });
};

/**
 * Odrzucony wniosek urlopowy.
 *
 * Wcześniej odrzucenie nie szło mailem wcale i pracownik dowiadywał się o nim
 * dopiero, zaglądając do panelu — czyli zwykle wtedy, gdy już planował wolne.
 * Bez przypomnienia o Comarchu: nie ma czego tam wypisywać.
 */
export const notifyAbsenceRejected = async (absence, user) => {
  const { to, cc } = recipients(absence.userID, user?.section);

  const zakres = formatDateRange(absence.dateFrom, absence.dateTo);

  const body = compose([
    `Wniosek urlopowy został odrzucony.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${absence.userID}`],
    ["Rodzaj", absenceKindLabel(absence.kind)],
    ["Termin", zakres],
    ["Dni roboczych", String(absence.workDays)],
    ...(absence.decidedByName ? [["Odrzucił", absence.decidedByName]] : []),
    ...(absence.decisionNote ? [["Uwagi", absence.decisionNote]] : []),
    null,
    `Dni nie zostały zdjęte z puli. Jeśli termin da się zmienić, złóż nowy wniosek albo uzgodnij go z kierownikiem.`,
    linkLine("/urlopy", "Moje wnioski"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: urlop odrzucony — ${zakres}`,
    kind: "urlop-odrzucony",
    ...body,
  });
};

// --- 4. zatwierdzone nadgodziny / wcześniejsze wyjście ----------------------

/**
 * Jedna funkcja na oba rodzaje — bo to jeden obieg i jedna tabela. O tym, czy
 * wiadomość mówi "zostaję dłużej", czy "wcześniejsze wyjście", rozstrzyga
 * kindLabel; wymiar niesie znak, więc widać od razu, w którą stronę idzie saldo.
 */
export const notifyOvertimeApproved = async (request, user) => {
  const { to, cc } = recipients(request.userID, user?.section);

  const body = compose([
    `Wniosek został zatwierdzony.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${request.userID}`],
    ["Rodzaj", kindLabel(request.kind)],
    ["Wymiar", formatMinutes(signedMinutes(request), { withSign: true })],
    ["Data", formatDate(request.data)],
    ...(request.decidedByName ? [["Zatwierdził", request.decidedByName]] : []),
    ...(request.decisionNote ? [["Uwagi", request.decisionNote]] : []),
    null,
    // Saldo liczone PO decyzji, czyli już z tym wnioskiem — to pierwsza liczba,
    // o którą pracownik zapyta, a szukanie jej w panelu jest zbędnym krokiem.
    ["Saldo po tej decyzji", formatMinutes(getOvertimeBalance(request.userID), { withSign: true })],
    null,
    linkLine("/nadgodziny", "Moje nadgodziny"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: ${kindLabel(request.kind).toLowerCase()} — zatwierdzone`,
    kind: "nadgodziny-zatwierdzone",
    ...body,
  });
};

/**
 * Odrzucony wniosek o nadgodziny albo wcześniejsze wyjście. Saldo pokazujemy
 * jako "bez zmian" — przy wcześniejszym wyjściu to właśnie ta informacja jest
 * sednem: godziny nie zostały odpisane, a nieobecność trzeba wyjaśnić inaczej.
 */
export const notifyOvertimeRejected = async (request, user) => {
  const { to, cc } = recipients(request.userID, user?.section);

  const body = compose([
    `Wniosek został odrzucony.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${request.userID}`],
    ["Rodzaj", kindLabel(request.kind)],
    ["Wymiar", formatMinutes(signedMinutes(request), { withSign: true })],
    ["Data", formatDate(request.data)],
    ...(request.decidedByName ? [["Odrzucił", request.decidedByName]] : []),
    ...(request.decisionNote ? [["Uwagi", request.decisionNote]] : []),
    null,
    ["Saldo (bez zmian)", formatMinutes(getOvertimeBalance(request.userID), { withSign: true })],
    null,
    `Jeśli decyzja jest niejasna, wyjaśnij ją z kierownikiem.`,
    linkLine("/nadgodziny", "Moje nadgodziny"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: ${kindLabel(request.kind).toLowerCase()} — odrzucone`,
    kind: "nadgodziny-odrzucone",
    ...body,
  });
};

// --- 5. wnioski czekające na decyzję ---------------------------------------
//
// Dwa powiadomienia bliźniacze do tych na Google Chat (services/notifyGChat.js)
// i to jest świadome dublowanie, nie przeoczenie. Czat jest wspólną przestrzenią,
// którą trzeba mieć otwartą; mail dociera do kierownika, który akurat jej nie
// ogląda, i zostaje w skrzynce, dopóki ktoś się nim nie zajmie. Kanały wyłącza
// się niezależnie (GCHAT_WEBHOOK_URL kontra email_login), więc firma może
// zostawić jeden, drugi albo oba.

/**
 * Nowy wniosek urlopowy pracownika. Wyłącznie do kierowników.
 *
 * Wołane TYLKO dla wniosków pracownika — nieobecność wpisana przez kierownika
 * jest zatwierdzona w chwili powstania i nie ma czego rozpatrywać. Od tamtej
 * sytuacji jest notifyAbsenceRecorded niżej.
 */
export const notifyAbsencePending = async (absence, user) => {
  const { to, cc } = managersOf(user?.section);
  const zakres = formatDateRange(absence.dateFrom, absence.dateTo);

  const body = compose([
    `Nowy wniosek urlopowy czeka na decyzję.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${absence.userID}`],
    ["Rodzaj", absenceKindLabel(absence.kind)],
    ["Termin", zakres],
    // Dni ROBOCZE, nie kalendarzowe — to ta liczba schodzi z puli i to o nią
    // kierownik zapyta w pierwszej kolejności.
    ["Dni roboczych", String(absence.workDays)],
    ...(absence.reason ? [["Powód", absence.reason]] : []),
    null,
    linkLine("/urlopy/zarzadzaj", "Rozpatrz wniosek"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: wniosek urlopowy do rozpatrzenia — ${zakres}`,
    kind: "urlop-do-rozpatrzenia",
    ...body,
  });
};

/** Nowy wniosek o nadgodziny albo wcześniejsze wyjście. Wyłącznie do kierowników. */
export const notifyOvertimePending = async (request, user) => {
  const { to, cc } = managersOf(user?.section);

  const body = compose([
    `Nowy wniosek czeka na decyzję.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${request.userID}`],
    ["Rodzaj", kindLabel(request.kind)],
    ["Wymiar", formatMinutes(signedMinutes(request), { withSign: true })],
    ["Data", formatDate(request.data)],
    ...(request.reason ? [["Powód", request.reason]] : []),
    null,
    // Saldo PRZED decyzją: wniosek jeszcze nie jest zatwierdzony, więc go nie
    // zmienia, a kierownik decyduje w kontekście tego, co pracownik ma na koncie.
    ["Aktualne saldo pracownika", formatMinutes(getOvertimeBalance(request.userID), { withSign: true })],
    null,
    linkLine("/nadgodziny/zarzadzaj", "Rozpatrz wniosek"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: ${kindLabel(request.kind).toLowerCase()} — do rozpatrzenia`,
    kind: "nadgodziny-do-rozpatrzenia",
    ...body,
  });
};

/**
 * Zgłoszenie korekty dzisiejszej karty (services/cardCorrections.js).
 * Wyłącznie do kierowników — jak pozostałe "do rozpatrzenia".
 */
export const notifyCorrectionPending = async (request, user) => {
  const { to, cc } = managersOf(user?.section);
  const dzienKarty = formatDate(request.day);

  const body = compose([
    `Pracownik zgłasza korektę dzisiejszej karty pracy.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${request.userID}`],
    ["Dzień", dzienKarty],
    ["Teraz", formatCardSpan(request.beforeStartHm, request.beforeEndHm, request.beforeOpen)],
    ["Zgłoszone", formatCardSpan(request.startHm, request.endHm, request.open)],
    ["Powód", request.reason],
    null,
    linkLine("/korekty/zarzadzaj", "Rozpatrz zgłoszenie"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: korekta karty do rozpatrzenia — ${dzienKarty}`,
    kind: "korekta-do-rozpatrzenia",
    ...body,
  });
};

/**
 * Decyzja o zgłoszeniu korekty. Przy zatwierdzeniu "Jest" bierzemy z karty PO
 * zapisie, nie ze zgłoszenia — to ma być potwierdzenie stanu ewidencji.
 * Mail zastępuje notifyCardChanged: ta sama zmiana nie powinna przyjść dwa razy.
 */
export const notifyCorrectionDecided = async (request, user, card) => {
  const { to, cc } = recipients(request.userID, user?.section);
  const dzienKarty = formatDate(request.day);
  const approved = request.status === "approved";
  const jest = card
    ? formatCardSpan(
        godzinaKarty(card.startTime),
        card.status === "finishWork" ? godzinaKarty(card.endTime) : null,
        card.status !== "finishWork"
      )
    : null;

  const body = compose([
    approved ? `Zgłoszenie korekty karty zostało zatwierdzone.` : `Zgłoszenie korekty karty zostało odrzucone.`,
    null,
    ["Pracownik", user ? `${user.name} ${user.surname}` : `użytkownik #${request.userID}`],
    ["Dzień", dzienKarty],
    ["Było", formatCardSpan(request.beforeStartHm, request.beforeEndHm, request.beforeOpen)],
    ["Zgłoszone", formatCardSpan(request.startHm, request.endHm, request.open)],
    ...(jest ? [["Jest", jest]] : []),
    ...(request.decidedByName ? [[approved ? "Zatwierdził" : "Odrzucił", request.decidedByName]] : []),
    ...(request.decisionNote ? [["Uwagi", request.decisionNote]] : []),
    null,
    linkLine("/korekty", "Moje zgłoszenia"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: korekta karty — ${approved ? "zatwierdzona" : "odrzucona"} — ${dzienKarty}`,
    kind: approved ? "korekta-zatwierdzona" : "korekta-odrzucona",
    ...body,
  });
};

// --- 6. wpisy zrobione przez kierownika ------------------------------------
//
// Wspólny mianownik tej grupy: ktoś ZMIENIŁ CUDZĄ EWIDENCJĘ. Pracownik nie
// klikał, nie składał wniosku i bez maila nie ma jak się o tym dowiedzieć —
// dotąd jedynym śladem był podpis w tabeli, do której musiałby sam zajrzeć,
// albo wpis w logu serwera, którego nie widzi w ogóle.
//
// Adresaci jak w reszcie: pracownik w To, komplet kierowników sekcji w Cc.
// Kierownik, który zmianę zrobił, dostaje własną kopię i tak ma zostać —
// przy dwóch osobach obsługujących sekcję to jedyny sposób, żeby druga
// wiedziała, co zrobiła pierwsza.

const stmtActorName = db.prepare(`SELECT name, surname FROM Users WHERE id = ?`);

/**
 * Podpis pod zmianą — PEŁNE imię i nazwisko, dociągane z bazy.
 *
 * Token JWT niesie samo imię (`token.name`), a pod zmianą w cudzej ewidencji
 * "Michał" jest bezużyteczne w firmie, w której są dwa. Ta sama sztuczka co
 * w services/decideAbsence.js, łącznie z zapasem: gdy konta już nie ma, zostaje
 * to, co przyszło z trasy.
 */
const kto = (actor) => {
  const row = actor?.userID ? stmtActorName.get(Number(actor.userID)) : null;
  return row ? `${row.name} ${row.surname}` : actor?.name || "kierownik";
};

/**
 * Nieobecność wpisana przez kierownika — L4, urlop na żądanie, urlop zgłoszony
 * telefonicznie. Taki wpis powstaje OD RAZU ZATWIERDZONY (autoApprove
 * w services/createAbsence.js), więc nigdy nie przechodzi przez trasę decyzji
 * i nie wywołałby notifyAbsenceApproved.
 */
export const notifyAbsenceRecorded = async (absence, owner, actor) => {
  const { to, cc } = recipients(absence.userID, owner?.section);
  const zakres = formatDateRange(absence.dateFrom, absence.dateTo);

  const body = compose([
    `Kierownik wpisał nieobecność na twoje konto.`,
    null,
    ["Pracownik", owner ? `${owner.name} ${owner.surname}` : `użytkownik #${absence.userID}`],
    ["Rodzaj", absenceKindLabel(absence.kind)],
    ["Termin", zakres],
    ["Dni roboczych", String(absence.workDays)],
    ["Wpisał", kto(actor)],
    ...(absence.reason ? [["Powód", absence.reason]] : []),
    null,
    // Wpis kierownika zamyka sprawę tylko w Punktualniku. Urlop pracownik i tak
    // musi sam wypisać w Comarchu, a przy oddaniu krwi donieść zaświadczenie —
    // ten obowiązek idzie PRZED resztą, żeby nie zginął jako dopisek na końcu.
    // Wyjątkiem jest L4: rozlicza je zwolnienie, pracownik nic nie wypisuje.
    ...(requiresCertificate(absence.kind)
      ? [CERTIFICATE_NOTE]
      : absence.kind === "sick_leave"
      ? []
      : [
          `UWAGA: urlop trzeba jeszcze samodzielnie wypisać w systemie Comarch. Wpis kierownika w Punktualniku nie przenosi się tam sam — bez wpisu w Comarchu urlop nie jest rozliczony.`,
        ]),
    `W Punktualniku wpis jest już zatwierdzony i nie wymaga osobnego wniosku. Jeśli termin albo rodzaj się nie zgadza, odezwij się do kierownika.`,
    linkLine("/urlopy", "Moje nieobecności"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: wpisano nieobecność — ${zakres}`,
    kind: "nieobecnosc-wpisana",
    ...body,
  });
};

/**
 * Przydział dni urlopu do puli. `days` bywa UJEMNE i to jest poprawne — tak
 * wygląda korekta po zmianie wymiaru etatu (services/addLeaveAllowance.js),
 * więc wiadomość musi umieć nazwać obie sytuacje.
 */
export const notifyAllowanceAdded = async (allowance, owner, actor) => {
  const { to, cc } = recipients(allowance.userID, owner?.section);
  const ujemny = Number(allowance.days) < 0;

  const body = compose([
    ujemny ? `Kierownik skorygował twoją pulę urlopową w dół.` : `Kierownik dopisał dni do twojej puli urlopowej.`,
    null,
    ["Pracownik", owner ? `${owner.name} ${owner.surname}` : `użytkownik #${allowance.userID}`],
    ["Rok", String(allowance.year)],
    ["Zmiana", `${allowance.days > 0 ? "+" : ""}${allowance.days} dni`],
    ["Wpisał", allowance.createdByName || kto(actor)],
    ...(allowance.note ? [["Uwagi", allowance.note]] : []),
    null,
    `Pula ma historię: to jest kolejny wpis, a nie nadpisanie poprzedniej liczby. Aktualne saldo dni zobaczysz w module urlopów.`,
    linkLine("/urlopy", "Moja pula"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: zmiana puli urlopowej ${allowance.year} (${allowance.days > 0 ? "+" : ""}${allowance.days} dni)`,
    kind: "pula-urlopowa",
    ...body,
  });
};

// Co dokładnie zrobiono z kartą czasu. Jedna tablica zamiast trzech niemal
// identycznych funkcji — różnią się czasownikiem i pierwszym zdaniem.
const CARD_ACTIONS = {
  created: {
    czasownik: "dopisał",
    zdanie: "Kierownik dopisał kartę czasu za dzień, w którym nie odbito wejścia.",
    temat: "dopisano kartę czasu",
  },
  corrected: {
    czasownik: "poprawił",
    zdanie: "Kierownik poprawił godziny na twojej karcie czasu.",
    temat: "poprawiono kartę czasu",
  },
  deleted: {
    czasownik: "usunął",
    zdanie: "Kierownik usunął twoją kartę czasu. Wpis nie istnieje już w ewidencji.",
    temat: "usunięto kartę czasu",
  },
};

/**
 * Zmiana karty czasu przez kierownika (services/manageTime.js).
 *
 * `before` podajemy tylko przy korekcie — bez porównania "było → jest"
 * wiadomość mówiłaby wyłącznie, że coś się zmieniło, i nie dałoby się
 * stwierdzić, czy zmiana jest tą, o którą pracownik prosił.
 *
 * Sekcję bierzemy z KARTY, nie z konta pracownika: karta trzyma sekcję z dnia
 * zapisu i tą samą regułą zawęża się panel korekty (services/getSectionTimes.js).
 * Inaczej po przejściu do innego zespołu mail o poprawce starego dnia poszedłby
 * do kierowników, którzy tej karty w ogóle nie widzą.
 */
export const notifyCardChanged = async (card, action, actor, before) => {
  const opis = CARD_ACTIONS[action];
  if (!opis) return false;

  const { to, cc } = recipients(card.userID, card.section);
  const dzienKarty = formatDate(card.data);

  // Karta w toku ma w endTime i totalWorkTime PLAN (wejście + osiem godzin),
  // a nie pomiar — w wiadomości wyglądałby jak wpisane wyjście.
  const godziny = (row) => {
    if (!row?.startTime || !row?.endTime) return "—";
    if (row.status === "workInProgress") return `${godzinaKarty(row.startTime)} – w toku`;
    return `${godzinaKarty(row.startTime)} – ${godzinaKarty(row.endTime)} (${row.totalWorkTime})`;
  };

  const body = compose([
    opis.zdanie,
    null,
    ["Pracownik", `${card.name} ${card.surname}`],
    ["Dzień", dzienKarty],
    ...(before ? [["Było", godziny(before)]] : []),
    [action === "deleted" ? "Usunięta karta" : before ? "Jest" : "Godziny", godziny(card)],
    ["Kto", `${kto(actor)} — ${opis.czasownik}`],
    null,
    `Jeśli to nie zgadza się z twoją dniówką, zgłoś to kierownikowi.`,
    linkLine("/time/zarzadzaj", "Karty czasu (kierownik)"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: ${opis.temat} — ${dzienKarty}`,
    kind: `karta-${action}`,
    ...body,
  });
};

const ENTRY_ACTIONS = {
  corrected: {
    zdanie: "Kierownik poprawił twój wpis w raporcie zadań.",
    temat: "poprawiono wpis zadania",
  },
  deleted: {
    zdanie: "Kierownik usunął twój wpis z raportu zadań. Wpisu nie da się przywrócić.",
    temat: "usunięto wpis zadania",
  },
};

/**
 * Korekta albo usunięcie CUDZEGO wpisu zadania (pages/api/entries/[id].js).
 *
 * Wołane wyłącznie wtedy, gdy wpis należy do kogoś innego niż zalogowany —
 * o własnej poprawce nie ma kogo zawiadamiać. Trasa rozstrzyga to obecnością
 * `actor`, tą samą flagą, która decyduje o podpisie "popr." i o wpisie w logu.
 */
export const notifyTaskEntryChanged = async (entry, action, actor, owner, reason) => {
  const opis = ENTRY_ACTIONS[action];
  if (!opis) return false;

  const { to, cc } = recipients(entry.userID, entry.section);

  const body = compose([
    opis.zdanie,
    null,
    ["Pracownik", owner ? `${owner.name} ${owner.surname}` : `użytkownik #${entry.userID}`],
    ["Dzień", formatDate(entry.data)],
    ["Projekt", entry.projectName || "(nie wskazano)"],
    ["Opis", entry.description || "(pusty)"],
    ["Godziny", entry.startedAt && entry.endedAt ? `${godzinaZadania(entry.startedAt)} – ${godzinaZadania(entry.endedAt)}` : "—"],
    ["Wymiar", formatDuration(entry.seconds ?? 0)],
    ["Kto", kto(actor)],
    ...(reason ? [["Powód", reason]] : []),
    null,
    linkLine("/zadania", "Moje zadania"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: ${opis.temat} — ${formatDate(entry.data)}`,
    kind: `zadanie-${action}`,
    ...body,
  });
};

// --- 7. cotygodniowe przypomnienie o niedogodzinach -------------------------

/**
 * Ujemne saldo nadgodzin poniżej progu (services/weeklyUndertimeJob.js).
 *
 * Jedyne powiadomienie w tym module, którego nie wywołuje żadne zdarzenie —
 * nikt niczego nie kliknął, po prostu minął wtorek. Dlatego wiadomość musi sama
 * powiedzieć, DLACZEGO przyszła i co zrobić, żeby nie przyszła znowu.
 *
 * To ostatnie zdanie nie jest uprzejmością: Punktualnik nie łączy modułu urlopów
 * z modułem nadgodzin, więc wypisanie urlopu NIE podniesie salda samo — dopiero
 * osobny wniosek nadgodzinowy, złożony po zatwierdzeniu urlopu. Bez tej
 * informacji pracownik, który zrobił wszystko jak trzeba, dostanie za tydzień
 * to samo i uzna, że system się zaciął.
 */
export const notifyUndertimeReminder = async (person) => {
  const { to, cc } = recipients(person.id, person.section);
  const saldo = formatMinutes(person.balance, { withSign: true });

  const body = compose([
    `Twoje saldo nadgodzin jest na minusie i wymaga pokrycia urlopem.`,
    null,
    ["Pracownik", `${person.name} ${person.surname}`],
    ["Saldo nadgodzin", saldo],
    null,
    `Wypisz urlop na pokrycie brakujących godzin i uzgodnij termin z kierownikiem.`,
    `Saldo w Punktualniku nie podniesie się samo — po wypisaniu urlopu i zatwierdzeniu przez kierownika, należy zgłosić nadgodziny osobnym wpisem w module nadgodzin. Dopóki saldo zostaje poniżej progu, ta wiadomość wraca w każdy wtorek.`,
    linkLine("/nadgodziny", "Moje nadgodziny"),
    linkLine("/urlopy", "Moje urlopy"),
  ]);

  return sendMail({
    to,
    cc,
    subject: `Punktualnik: niedogodziny do pokrycia — ${saldo}`,
    kind: "niedogodziny-przypomnienie",
    ...body,
  });
};

export { mailEnabled };
