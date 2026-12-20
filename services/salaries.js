import db from "./db";
import { requireEditor } from "./responsibilities";
import { canSeeSalaries } from "./roles";
import { now as appNow, TS_FORMAT } from "./workday";
import { CHANGE_KINDS, CONTRACT_TYPES, SALARY_MAX, SALARY_NOTE_MAX } from "../utils/salaries";

// Pensje i umowy. Wyłącznie dla kont z canSeeSalaries.
//
// Te dane NIE wchodzą do getChart() ani getPersonSheet(): tamte odpowiedzi idą
// do każdego, kto ma dostęp do schematu, a schemat bywa pokazywany na rzutniku.
// Pensje mają własne trasy z własną bramką i przeglądarka dostaje je dopiero
// wtedy, gdy ktoś o nie poprosi.

const signature = (by) => ({ updatedAt: appNow().format(TS_FORMAT), updatedBy: by.id, updatedByName: by.name });

const COLUMNS = `id, userID, month, kind, net, gross, raiseNet, note`;
const stmtAll = db.prepare(`SELECT ${COLUMNS} FROM SalaryChanges ORDER BY userID, month`);
const stmtOf = db.prepare(`SELECT ${COLUMNS} FROM SalaryChanges WHERE userID = ? ORDER BY month`);
const stmtChange = db.prepare(`SELECT ${COLUMNS} FROM SalaryChanges WHERE id = ?`);
const stmtInsert = db.prepare(
  `INSERT INTO SalaryChanges (userID, month, kind, net, gross, raiseNet, note, updatedAt, updatedBy, updatedByName)
   VALUES (@userID, @month, @kind, @net, @gross, @raiseNet, @note, @updatedAt, @updatedBy, @updatedByName)`
);
const stmtUpdate = db.prepare(
  `UPDATE SalaryChanges SET month = @month, kind = @kind, net = @net, gross = @gross, raiseNet = @raiseNet, note = @note,
          updatedAt = @updatedAt, updatedBy = @updatedBy, updatedByName = @updatedByName
    WHERE id = @id`
);
const stmtDelete = db.prepare(`DELETE FROM SalaryChanges WHERE id = ?`);

const stmtContracts = db.prepare(`SELECT userID, type, indefinite, endDate FROM EmploymentContracts`);
const stmtContract = db.prepare(`SELECT userID, type, indefinite, endDate FROM EmploymentContracts WHERE userID = ?`);
const stmtSaveContract = db.prepare(
  `INSERT INTO EmploymentContracts (userID, type, indefinite, endDate, updatedAt, updatedBy, updatedByName)
   VALUES (@userID, @type, @indefinite, @endDate, @updatedAt, @updatedBy, @updatedByName)
   ON CONFLICT(userID) DO UPDATE SET type = excluded.type, indefinite = excluded.indefinite,
     endDate = excluded.endDate, updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy,
     updatedByName = excluded.updatedByName`
);

const contractView = (row) => ({
  type: row?.type ?? "",
  indefinite: Boolean(row?.indefinite),
  endDate: row?.endDate ?? null,
  ended: Boolean(row?.endDate && row.endDate < appNow().format("YYYY-MM-DD")),
});

/** Obecna pensja i ostatnia podwyżka. Wpis z przyszłą datą jeszcze nie obowiązuje. */
const summarize = (history) => {
  const month = appNow().format("YYYY-MM");
  const inForce = history.filter((h) => h.month <= month);
  const pick = (row) => row && { month: row.month, net: row.net, gross: row.gross, raiseNet: row.raiseNet };
  return {
    current: pick(inForce[inForce.length - 1]) ?? null,
    lastRaise: pick(inForce.filter((h) => h.kind === "podwyzka").pop()) ?? null,
  };
};

// Procent liczymy netto do netto, a gdy którejś kwoty brakuje — brutto do brutto.
// Nigdy na krzyż.
const growth = (row, previous) => {
  const base = previous && ["net", "gross"].find((k) => row[k] && previous[k]);
  return base ? { base, percent: ((row[base] - previous[base]) / previous[base]) * 100 } : null;
};

/** Komplet na ekran osoby, historia od najnowszej. */
export const getPaySheet = (userID) => {
  const history = stmtOf.all(Number(userID));
  const month = appNow().format("YYYY-MM");
  return {
    ...summarize(history),
    contract: contractView(stmtContract.get(Number(userID))),
    history: history
      .map((row, i) => ({ ...row, growth: growth(row, history[i - 1]), upcoming: row.month > month }))
      .reverse(),
  };
};

/** Skrót na karty schematu: userID → {current, lastRaise, contract}. */
export const getPayByUser = () => {
  const histories = {};
  stmtAll.all().forEach((row) => (histories[row.userID] ??= []).push(row));
  const contracts = Object.fromEntries(stmtContracts.all().map((c) => [c.userID, c]));
  const ids = new Set([...Object.keys(histories), ...Object.keys(contracts)]);
  return Object.fromEntries(
    [...ids].map((id) => [id, { ...summarize(histories[id] ?? []), contract: contractView(contracts[id]) }])
  );
};

// --- zmiany -----------------------------------------------------------------

export const getSalaryChange = (id) =>
  /^\d+$/.test(String(id ?? "")) ? stmtChange.get(Number(id)) || null : null;

export const createSalaryChange = (userID, fields, by) =>
  stmtInsert.run({ userID: Number(userID), ...fields, ...signature(by) });
export const updateSalaryChange = (id, fields, by) => stmtUpdate.run({ id: Number(id), ...fields, ...signature(by) });
export const deleteSalaryChange = (id) => stmtDelete.run(Number(id));
export const saveContract = (userID, fields, by) =>
  stmtSaveContract.run({ userID: Number(userID), ...fields, ...signature(by) });

// --- wejście z żądań --------------------------------------------------------

const text = (value) => String(value ?? "").trim();

/** Puste → null, „12 345” → 12345, cokolwiek innego → NaN. */
const amount = (value) => {
  const raw = text(value).replace(/\s/g, "");
  if (!raw) return null;
  const n = /^\d+$/.test(raw) ? Number(raw) : NaN;
  return n > 0 && n <= SALARY_MAX ? n : NaN;
};

/** @returns {{month, kind, net, gross, raiseNet, note}|{error: string}} */
export const parseSalaryChange = (input, userID, current = null) => {
  const month = text(input?.month);
  const kind = text(input?.kind);
  const note = text(input?.note);
  const [net, gross, raiseNet] = [input?.net, input?.gross, input?.raiseNet].map(amount);

  if (!/^(19|20)\d{2}-(0[1-9]|1[0-2])$/.test(month)) return { error: "Podaj miesiąc w postaci RRRR-MM, np. 2026-10." };
  if (!CHANGE_KINDS.some((k) => k.value === kind)) return { error: "Nieznany rodzaj wpisu." };
  if ([net, gross, raiseNet].some(Number.isNaN)) return { error: "Kwoty podaj w pełnych złotych, bez groszy." };
  if (net === null && gross === null) return { error: "Podaj kwotę netto albo brutto." };
  if (net !== null && gross !== null && net > gross) return { error: "Kwota netto nie może być wyższa niż brutto." };
  if (note.length > SALARY_NOTE_MAX) return { error: `Uwaga może mieć najwyżej ${SALARY_NOTE_MAX} znaków.` };
  if (stmtOf.all(Number(userID)).some((h) => h.month === month && h.id !== current?.id)) {
    return { error: "Ta osoba ma już wpis za ten miesiąc. Popraw istniejący." };
  }
  // Kwota podwyżki ma sens tylko przy podwyżce.
  return { month, kind, net, gross, raiseNet: kind === "podwyzka" ? raiseNet : null, note };
};

/** @returns {{type, indefinite, endDate}|{error: string}} */
export const parseContract = (input) => {
  const type = text(input?.type);
  const endDate = text(input?.endDate) || null;
  if (!CONTRACT_TYPES.some((t) => t.value === type)) return { error: "Nieznany rodzaj umowy." };
  if (input?.indefinite === true) return { type, indefinite: 1, endDate: null };
  // Porównanie po sparsowaniu odrzuca też 31 lutego.
  const parsed = endDate && new Date(`${endDate}T00:00:00Z`);
  if (parsed && (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== endDate)) {
    return { error: "Podaj prawidłową datę końca umowy." };
  }
  return { type, indefinite: 0, endDate };
};

/** Bramka tras z pensjami: jak requireEditor, ale na osobnej liście kont. */
export const requireSalaryAccess = (req, res, methods) => {
  // Bez kopii w pamięci podręcznej przeglądarki i pośredników (Cloudflare).
  res.setHeader("Cache-Control", "private, no-store");
  return requireEditor(req, res, methods, canSeeSalaries);
};
