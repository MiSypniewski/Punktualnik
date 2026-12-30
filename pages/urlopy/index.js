import { useState } from "react";
import { useRouter } from "next/router";
import { getActiveToken } from "../../services/session";
import classNames from "classnames";
import dayjs from "dayjs";
import BaseLayout from "../../components/baseLayout";
import AbsenceBadge from "../../components/absenceBadge";
import { Input, Select, Textarea } from "../../components/ui/field";
import Button from "../../components/ui/button";
import Plate from "../../components/ui/plate";
import Alert from "../../components/ui/alert";
import PageHeader from "../../components/ui/pageHeader";
import EmptyState from "../../components/ui/emptyState";
import FormatChoice from "../../components/ui/formatChoice";
import { TableWrap, Table, Th, Td, Tr, Num } from "../../components/ui/table";
import { DownloadIcon } from "../../components/ui/icons";
import { formatDateRange, formatDateTime } from "../../utils";
import getAbsencesForUser from "../../services/getAbsencesForUser";
import { getLeaveData } from "../../services/leaveBalance";
import { allocateLeave, leaveAfter, splitFor } from "../../services/leavePool";
import {
  ABSENCE_KINDS,
  SELF_SERVICE_KINDS,
  absenceKindLabel,
  usesPool,
  decisionVerb,
} from "../../services/absenceKinds";
import { countWorkingDays, isWorkingDay } from "../../services/workingDays";
import { now as appNow } from "../../services/workday";

export async function getServerSideProps(ctx) {
  const token = await getActiveToken(ctx.req);

  if (!token) {
    return { redirect: { destination: "/users/signin", permanent: false } };
  }

  // appNow(), nie dayjs(): rok bierzemy w strefie firmy, żeby 1 stycznia nad
  // ranem serwer w innej strefie nie pokazał puli z poprzedniego roku.
  const year = appNow().year();

  return {
    props: {
      year,
      leave: getLeaveData(token.userID),
      absences: getAbsencesForUser(token.userID),
    },
  };
}

const dayWord = (n) => {
  if (n === 1) return "dzień";
  return "dni";
};

/** Dzisiaj, a jeśli dziś jest wolne — najbliższy dzień roboczy. */
const nextWorkingDay = () => {
  let d = dayjs();
  // Pętla domknięta z zapasem: najdłuższa seria wolnego w polskim kalendarzu to
  // kilka dni (Boże Narodzenie w weekend), a warunek chroni przed nieskończoną
  // pętlą, gdyby kalendarz kiedyś zwrócił coś nieoczekiwanego.
  for (let i = 0; i < 14 && !isWorkingDay(d); i += 1) d = d.add(1, "day");
  return d.format("YYYY-MM-DD");
};

/** Płyta z saldem jednego roku. */
const BalancePlate = ({ year, currentYear, balance }) => (
  <Plate className="flex-1 min-w-[16rem] p-4">
    <p className="text-xs font-semibold uppercase tracking-signage text-muted">
      {year < currentYear ? `Urlop zaległy z ${year}` : `Urlop wypoczynkowy — pozostało na ${year}`}
    </p>
    <p
      className={classNames("font-mono text-3xl font-medium tabular-nums", {
        "text-danger-strong": balance.left < 0,
        "text-body": balance.left > 0,
        "text-muted": balance.left === 0,
      })}
    >
      {balance.left} {dayWord(balance.left)}
    </p>
    {/* Trzy liczby zamiast jednej: "zostało 21" bez "z 26" nie mówi, czy
        to dużo, czy mało, a bez "wykorzystano 5" nie da się sprawdzić, czy
        zgadza się z własną pamięcią. */}
    <p className="mt-2 text-xs text-muted">
      Przydzielone: {balance.granted} · wykorzystane: {balance.used}
      {balance.usedLater > 0 && ` (w tym na urlop po ${year} r.: ${balance.usedLater})`}
      {balance.pendingCount > 0 &&
        ` · w oczekiwaniu: ${balance.pendingDays} ${dayWord(balance.pendingDays)} (${balance.pendingCount})`}
    </p>
    {balance.granted === 0 ? (
      // Brak przydziału to nie przekroczenie puli — na przełomie roku to stan
      // zwykły, dopóki kierownik nie dopisze dni na nowy rok.
      <p className="mt-2 text-xs text-muted">Kierownik nie przydzielił jeszcze dni na {year}.</p>
    ) : (
      balance.left < 0 && (
        <p className="mt-2 text-xs text-danger-strong">
          Saldo jest ujemne — urlop został udzielony ponad przydział.
        </p>
      )
    )}
  </Plate>
);

export default function Urlopy({ year, leave, absences }) {
  const router = useRouter();
  const refresh = () => router.replace(router.asPath, undefined, { scroll: false });

  // Formularz otwiera się na najbliższym dniu ROBOCZYM, nie na dzisiaj.
  // Wniosek składany w sobotę zaczynałby się inaczej od weekendu i witał
  // komunikatem „w tym zakresie nie ma dnia roboczego” — czyli czymś, co
  // wygląda jak błąd, zanim ktokolwiek cokolwiek zrobił.
  const [kind, setKind] = useState(SELF_SERVICE_KINDS[0]);
  const [dateFrom, setDateFrom] = useState(nextWorkingDay);
  const [dateTo, setDateTo] = useState(nextWorkingDay);
  const [reason, setReason] = useState("");
  const [err, setErr] = useState("");
  // Potwierdzenie stoi nad przyciskiem, tam gdzie pracownik właśnie kliknął.
  // Wcześniej sukces nie zostawiał śladu poza nowym wierszem w historii,
  // zwykle poza ekranem — i kusił, żeby wysłać wniosek drugi raz.
  const [saved, setSaved] = useState("");
  const [cancelled, setCancelled] = useState("");
  const [busy, setBusy] = useState(false);
  const [format, setFormat] = useState("csv");

  // Ile dni ZEJDZIE — policzone w przeglądarce, zanim wniosek pojedzie na
  // serwer. To jest odpowiedź na pytanie, które pracownik zadaje sobie przy
  // każdym wniosku obejmującym weekend: "to mi zabierze pięć dni czy siedem?".
  // services/workingDays.js nie dotyka bazy, więc wchodzi do bundla i liczy
  // dokładnie tak samo jak serwer przy zapisie.
  const workDays = countWorkingDays(dateFrom, dateTo);
  const poolKind = usesPool(kind);
  // Podgląd liczy ten sam kod co serwer (services/leavePool.js): najpierw dni
  // zaległe, potem pula roku wniosku.
  const request = {
    id: Number.MAX_SAFE_INTEGER,
    kind,
    dateFrom,
    year: Number(dateFrom.slice(0, 4)),
    workDays,
  };
  const ready = poolKind && workDays > 0;
  const afterRequest = ready ? leaveAfter(leave.allowances, leave.absences, request) : null;
  const split = ready ? splitFor(leave.allowances, leave.absences, request) : [];

  // Bieżący rok zawsze; zaległy, dopóki coś w nim zostało albo schodzi z niego
  // tegoroczny urlop; przyszły dopiero, gdy coś się w nim dzieje.
  const pools = allocateLeave(leave.allowances, leave.absences);
  const EMPTY = { granted: 0, used: 0, usedLater: 0, left: 0, pendingDays: 0, pendingCount: 0 };
  if (!pools.has(year)) pools.set(year, EMPTY);
  const plates = [...pools]
    .filter(([y, p]) => y >= year || p.left > 0 || (y === year - 1 && p.usedLater > 0))
    .sort(([x], [y]) => x - y);

  // Każda zmiana pola gasi potwierdzenie: „Wysłano” przy innych danych
  // w formularzu sugerowałoby, że wysłały się właśnie te.
  const edit = (setter) => (value) => {
    setSaved("");
    setter(value);
  };

  const submit = async (e) => {
    e.preventDefault();
    setSaved("");
    setCancelled("");

    if (!dateFrom || !dateTo) return setErr("Podaj obie daty.");
    if (dateTo < dateFrom) return setErr("Data „do” jest wcześniejsza niż „od”.");
    // Te same warunki co w services/createAbsence.js — tutaj po to, żeby nie
    // płacić żądaniem za odmowę, którą widać na miejscu.
    if (workDays === 0) return setErr("W tym zakresie nie ma ani jednego dnia roboczego.");
    if (dateFrom.slice(0, 4) !== dateTo.slice(0, 4)) {
      return setErr("Nieobecność nie może przechodzić przez koniec roku — podziel ją na dwa wnioski.");
    }

    setErr("");
    setBusy(true);
    try {
      const res = await fetch("/api/absences", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ kind, dateFrom, dateTo, reason }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErr(body.message || "Nie udało się złożyć wniosku.");
        return;
      }
      // Treść z odpowiedzi serwera, nie z formularza — potwierdzamy to, co
      // zapisano. O mailu do kierownika nie piszemy: bywa wyłączony.
      const a = body.absence;
      setReason("");
      setSaved(
        a
          ? `Wysłano wniosek: ${absenceKindLabel(a.kind)}, ${formatDateRange(a.dateFrom, a.dateTo)} (dni roboczych: ${a.workDays}). Czeka na decyzję kierownika.`
          : "Wysłano wniosek. Czeka na decyzję kierownika."
      );
      await refresh();
    } catch {
      setErr("Brak połączenia z serwerem.");
    } finally {
      setBusy(false);
    }
  };

  const cancel = async (id) => {
    setBusy(true);
    setErr("");
    setSaved("");
    setCancelled("");
    try {
      const res = await fetch(`/api/absences/${id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel" }),
      });
      if (!res.ok) {
        setErr("Nie udało się anulować — wniosek mógł zostać już rozpatrzony.");
      } else {
        setCancelled("Wniosek anulowany.");
      }
      await refresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <BaseLayout>
      <section>
        <PageHeader
          title="Moje urlopy"
          description="Pula liczy się na rok kalendarzowy: dni przydzielone przez kierownika minus wykorzystane. Najpierw schodzą dni zaległe z poprzednich lat, potem z roku, w którym wypada urlop. Zwolnienia lekarskie i urlop bezpłatny puli nie ruszają."
        />

        <div className="mb-8 flex flex-wrap gap-3">
          {plates.map(([y, p]) => (
            <BalancePlate key={y} year={y} currentYear={year} balance={p} />
          ))}
        </div>

        <form onSubmit={submit} className="mb-10 flex flex-col">
          <h2 className="mb-4 text-sm font-bold uppercase tracking-signage">Nowy wniosek</h2>

          <label className="mb-1 text-xs font-semibold uppercase tracking-signage text-muted">Rodzaj</label>
          {/* Tylko rodzaje, które pracownik zgłasza sam. L4 wpisuje kierownik po
              otrzymaniu zwolnienia, a urlop na żądanie — po telefonie; gdyby
              stały na tej liście, wniosek i tak odbiłby się od API. */}
          <Select value={kind} onChange={(e) => edit(setKind)(e.target.value)} className="mb-4">
            {SELF_SERVICE_KINDS.map((k) => (
              <option key={k} value={k}>
                {ABSENCE_KINDS[k].label}
                {ABSENCE_KINDS[k].usesPool ? "" : " (nie zdejmuje dni z puli)"}
              </option>
            ))}
          </Select>

          <div className="mb-4 flex gap-3 flex-wrap">
            <label className="flex flex-col">
              <span className="mb-1 text-xs font-semibold uppercase tracking-signage text-muted">Od</span>
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => {
                  setSaved("");
                  setDateFrom(e.target.value);
                  // Data końca idzie za początkiem, dopóki jest wcześniejsza —
                  // inaczej przesunięcie startu zostawiało niemożliwy zakres.
                  if (dateTo < e.target.value) setDateTo(e.target.value);
                }}
                className="!w-44"
                required
              />
            </label>
            <label className="flex flex-col">
              <span className="mb-1 text-xs font-semibold uppercase tracking-signage text-muted">Do</span>
              <Input
                type="date"
                value={dateTo}
                min={dateFrom}
                onChange={(e) => edit(setDateTo)(e.target.value)}
                className="!w-44"
                required
              />
            </label>
          </div>

          {/* Wymiar liczony na bieżąco. Bez tego pracownik dowiadywał się, ile
              dni schodzi, dopiero z salda po zatwierdzeniu wniosku. */}
          <p className="mb-4 text-sm">
            {workDays > 0 ? (
              <>
                To <strong>{workDays}</strong> {dayWord(workDays)} roboczych
                {poolKind ? (
                  <>
                    {" "}
                    · po zatwierdzeniu zostanie{" "}
                    <strong className={afterRequest < 0 ? "text-danger-strong" : undefined}>
                      {afterRequest} {dayWord(afterRequest)}
                    </strong>{" "}
                    (zejdzie {split.map((s) => `z puli ${s.year}: ${s.days}`).join(", ")})
                  </>
                ) : (
                  " · ten rodzaj nie zdejmuje dni z puli"
                )}
              </>
            ) : (
              <span className="text-muted">W wybranym zakresie nie ma dnia roboczego.</span>
            )}
          </p>

          <label className="mb-1 text-xs font-semibold uppercase tracking-signage text-muted">
            Powód (nieobowiązkowy)
          </label>
          <Textarea
            rows={2}
            value={reason}
            onChange={(e) => edit(setReason)(e.target.value)}
            maxLength={500}
            placeholder="np. wyjazd rodzinny"
            className="mb-6"
          />

          {err && (
            <Alert tone="danger" className="mb-4">
              {err}
            </Alert>
          )}
          <Alert tone="ok" className="mb-4">
            {saved}
          </Alert>

          <Button type="submit" size="lg" disabled={busy} className="self-start">
            {busy ? "Wysyłam…" : "Wyślij wniosek"}
          </Button>
        </form>

        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase tracking-signage">Historia</h2>
          <div className="flex items-center gap-2">
            <FormatChoice value={format} onChange={setFormat} />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => {
                // Nawigacja, nie fetch — inaczej nagłówek Content-Disposition
                // nie ma jak zadziałać i plik nie zaczyna się pobierać.
                window.location.href = `/api/report/urlopy?format=${format}`;
              }}
            >
              <DownloadIcon className="w-4 h-4" />
              Pobierz
            </Button>
          </div>
        </div>

        {/* Anulowanie dzieje się w tabeli, więc i potwierdzenie stoi przy niej. */}
        <Alert tone="ok" className="mb-3">
          {cancelled}
        </Alert>

        {absences.length === 0 ? (
          <EmptyState
            title="Brak wniosków"
            description="Złóż pierwszy wniosek formularzem powyżej."
          />
        ) : (
          <TableWrap>
            <Table>
              <thead>
                <Tr>
                  <Th>Termin</Th>
                  <Th>Rodzaj</Th>
                  <Th align="right">Dni</Th>
                  <Th>Status</Th>
                  <Th>Szczegóły</Th>
                  <Th />
                </Tr>
              </thead>
              <tbody>
                {absences.map((a) => (
                  <Tr key={a.id}>
                    <Td>{formatDateRange(a.dateFrom, a.dateTo)}</Td>
                    <Td>{absenceKindLabel(a.kind)}</Td>
                    <Num>{a.workDays}</Num>
                    <Td>
                      <AbsenceBadge status={a.status} />
                    </Td>
                    <Td>
                      {a.reason && <span className="block">{a.reason}</span>}
                      {/* Kto wpisał, jeśli nie sam pracownik — L4 i urlopy
                          telefoniczne zakłada kierownik i to ma być widoczne. */}
                      {a.createdBy !== a.userID && a.createdByName && (
                        <span className="block text-xs text-muted">Wpisał: {a.createdByName}</span>
                      )}
                      {a.decidedByName && (
                        <span className="block text-xs text-muted">
                          {decisionVerb(a.status)}: {a.decidedByName},{" "}
                          {formatDateTime(a.decidedAt)}
                        </span>
                      )}
                      {a.decisionNote && <span className="block text-xs italic">„{a.decisionNote}”</span>}
                    </Td>
                    <Td>
                      {a.status === "pending" && (
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => cancel(a.id)}>
                          Anuluj
                        </Button>
                      )}
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          </TableWrap>
        )}
      </section>
    </BaseLayout>
  );
}
