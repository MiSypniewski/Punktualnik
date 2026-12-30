import db from "./db";
import { POOL_KINDS } from "./absenceKinds";
import { allocateLeave, carriedInto, leaveAfter } from "./leavePool";

// Pula urlopu: ile dni przydzielono, ile wykorzystano, ile zostało.
//
// Przydziały są ROCZNE, ale urlop schodzi z najstarszej puli, w której coś
// zostało (services/leavePool.js). Dlatego salda jednego roku nie da się
// policzyć samym SUM(...) WHERE year = ? — potrzebna jest cała historia osoby.
// To kilkadziesiąt wierszy na pracownika, więc liczymy je w pamięci.

// Lista rodzajów zdejmujących dni składana z absenceKinds.js. Interpolacja jest
// bezpieczna, bo klucze są stałymi z kodu, nigdy danymi z żądania.
const POOL_KINDS_SQL = POOL_KINDS.map((k) => `'${k}'`).join(", ");

const ABSENCES_SQL = `
  SELECT id, userID, kind, dateFrom, year, workDays, status
    FROM Absences
   WHERE status IN ('approved', 'pending') AND kind IN (${POOL_KINDS_SQL})`;

const stmtUserAllowances = db.prepare(`SELECT year, days FROM LeaveAllowance WHERE userID = ?`);
const stmtUserAbsences = db.prepare(`${ABSENCES_SQL} AND userID = ?`);
const stmtAllAllowances = db.prepare(`SELECT userID, year, days FROM LeaveAllowance`);
const stmtAllAbsences = db.prepare(ABSENCES_SQL);

const EMPTY = { granted: 0, used: 0, usedLater: 0, left: 0, pendingDays: 0, pendingCount: 0 };

/** Surowe dane do services/leavePool.js — strona liczy z nich także podgląd wniosku. */
export const getLeaveData = (userID) => ({
  allowances: stmtUserAllowances.all(Number(userID)),
  absences: stmtUserAbsences.all(Number(userID)),
});

const balanceFor = ({ allowances, absences }, year) => {
  const pools = allocateLeave(allowances, absences);
  return { ...(pools.get(year) ?? EMPTY), carried: carriedInto(pools, year) };
};

/**
 * @returns {{granted, used, usedLater, left, pendingDays, pendingCount, carried}}
 *   `left` — ile zostało w puli TEGO roku; bywa ujemne, bo kierownik może
 *   zatwierdzić urlop ponad przydział. `carried` — ile zostało z lat wcześniejszych.
 */
export const getLeaveBalance = (userID, year) => balanceFor(getLeaveData(userID), Number(year));

const getAllLeaveData = () => {
  const byUser = new Map();
  const of = (id) => {
    if (!byUser.has(id)) byUser.set(id, { allowances: [], absences: [] });
    return byUser.get(id);
  };
  stmtAllAllowances.all().forEach((l) => of(l.userID).allowances.push(l));
  stmtAllAbsences.all().forEach((a) => of(a.userID).absences.push(a));
  return byUser;
};

const NO_DATA = { allowances: [], absences: [] };

// u.role <> 'editor' — kiosk jest kontem współdzielonym, nie osobą, i nie ma
// własnego urlopu. Kto nie ma żadnych wpisów, i tak zostaje na liście z zerami.
const query = (sectionsWhere) => `
  SELECT u.id, u.name, u.surname, u.section, u.location
    FROM Users u
   WHERE u.isActive = 1 AND u.role <> 'editor'${sectionsWhere}
   ORDER BY u.surname, u.name`;

const cache = new Map();

/**
 * @param {string[]} [sections] undefined = wszyscy, [] = nikt
 * @param {number} year
 */
export const getLeaveBalances = (sections, year) => {
  if (Array.isArray(sections) && sections.length === 0) return [];

  const count = Array.isArray(sections) ? sections.length : 0;

  let stmt = cache.get(count);
  if (!stmt) {
    const where =
      count > 0
        ? ` AND u.section IN (${Array.from({ length: count }, (_, i) => `@sec${i}`).join(", ")})`
        : "";
    stmt = db.prepare(query(where));
    cache.set(count, stmt);
  }

  const params = {};
  if (count > 0) sections.forEach((s, i) => (params[`sec${i}`] = s));

  const data = getAllLeaveData();
  return stmt.all(params).map((u) => ({ ...u, ...balanceFor(data.get(u.id) ?? NO_DATA, Number(year)) }));
};

/**
 * Ile dni zostanie po zatwierdzeniu każdego z wniosków — do ostrzeżenia przy decyzji.
 * @param {object[]} requests wnioski oczekujące
 * @returns {Record<number, number>} id wniosku → dni; bez rodzajów spoza puli
 */
export const getLeaveAfter = (requests) => {
  const inPool = requests.filter((r) => POOL_KINDS.includes(r.kind));
  if (inPool.length === 0) return {};
  const data = getAllLeaveData();
  return Object.fromEntries(
    inPool.map((r) => {
      const { allowances, absences } = data.get(r.userID) ?? NO_DATA;
      return [r.id, leaveAfter(allowances, absences, r)];
    })
  );
};

export default getLeaveBalance;
