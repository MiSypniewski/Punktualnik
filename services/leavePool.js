import { POOL_KINDS } from "./absenceKinds.js";

// Zasada „najpierw stare dni”: urlop schodzi z najstarszej puli, w której coś
// zostało, a dopiero po jej wyczerpaniu z puli roku, w którym wypada.
//
// Urlop niewykorzystany w danym roku nie przepada, tylko staje się zaległy —
// styczniowy wypoczynek zużywa więc resztę poprzedniego roku. Do grudnia 2026
// schodził wprost z puli nowego roku i zaległe dni trzeba było przepisywać ręcznie.
//
// Podziału NIE zapisujemy w bazie: liczy się przy każdym odczycie z przydziałów
// i wniosków. Cofnięcie urlopu albo korekta puli same przeliczają resztę.
//
// Ten plik NIE importuje ./db — formularz pracownika liczy nim podgląd
// w przeglądarce, dokładnie tak samo jak serwer.

const byDate = (x, y) => x.dateFrom.localeCompare(y.dateFrom) || (x.id ?? 0) - (y.id ?? 0);

/** Zdejmuje dni jednej nieobecności; zwraca [{year, days}] od najstarszej puli. */
const take = (free, year, days) => {
  const parts = [];
  let rest = days;
  // Pula na minusie nie oddaje dni i nie obciąża następnych lat — ujemne saldo
  // zostaje w swoim roku, a o jego wyrównaniu decyduje kierownik.
  for (const y of [...free.keys()].filter((k) => k < year).sort((p, q) => p - q)) {
    const n = Math.min(rest, Math.max(free.get(y), 0));
    if (n > 0) {
      parts.push({ year: y, days: n });
      rest -= n;
    }
  }
  if (rest > 0) parts.push({ year, days: rest });
  parts.forEach((p) => free.set(p.year, (free.get(p.year) ?? 0) - p.days));
  return parts;
};

const run = (allowances, absences) => {
  const pools = new Map();
  const pool = (year) => {
    if (!pools.has(year)) {
      pools.set(year, { granted: 0, used: 0, usedLater: 0, left: 0, pendingDays: 0, pendingCount: 0 });
    }
    return pools.get(year);
  };
  allowances.forEach((l) => (pool(l.year).granted += l.days));

  const free = new Map([...pools].map(([y, p]) => [y, p.granted]));
  const parts = new Map();
  const inPool = absences.filter((a) => POOL_KINDS.includes(a.kind)).sort(byDate);

  // Kolejność po dacie urlopu, nie po dacie wniosku: grudzień ma pierwszeństwo
  // do starej puli także wtedy, gdy styczeń wypisano wcześniej.
  inPool
    .filter((a) => a.status === "approved")
    .forEach((a) => {
      const split = take(free, a.year, a.workDays);
      parts.set(a.id, split);
      split.forEach((s) => {
        pool(s.year).used += s.days;
        if (a.year > s.year) pool(s.year).usedLater += s.days;
      });
    });
  pools.forEach((p) => (p.left = p.granted - p.used));

  // Oczekujące nie zdejmują jeszcze dni, ale pokazujemy je przy puli, z której zejdą.
  inPool
    .filter((a) => a.status === "pending")
    .forEach((a) =>
      take(free, a.year, a.workDays).forEach((s) => {
        pool(s.year).pendingDays += s.days;
        pool(s.year).pendingCount += 1;
      })
    );

  return { pools: new Map([...pools].sort((x, y) => x[0] - y[0])), parts };
};

/** @returns {Map<number, {granted, used, usedLater, left, pendingDays, pendingCount}>} rok → pula */
export const allocateLeave = (allowances, absences) => run(allowances, absences).pools;

const approved = (allowances, absences, request) =>
  run(allowances, [
    ...absences.filter((a) => a.id !== request.id),
    { ...request, status: "approved" },
  ]);

/** Z których pul zejdzie wniosek po zatwierdzeniu. */
export const splitFor = (allowances, absences, request) =>
  approved(allowances, absences, request).parts.get(request.id) ?? [];

/** Zaległe dni: to, co zostało w pulach starszych niż `year`. */
export const carriedInto = (pools, year) =>
  [...pools].reduce((sum, [y, p]) => (y < year ? sum + Math.max(p.left, 0) : sum), 0);

/**
 * Ile dni zostanie po zatwierdzeniu: zaległe plus pula roku wniosku. Dolicza też
 * minus w latach późniejszych — grudniowy wniosek może wypchnąć styczniowy urlop
 * ponad przydział i kierownik ma to zobaczyć przed decyzją.
 */
export const leaveAfter = (allowances, absences, request) => {
  const { pools } = approved(allowances, absences, request);
  let sum = carriedInto(pools, request.year) + (pools.get(request.year)?.left ?? 0);
  pools.forEach((p, y) => {
    if (y > request.year) sum += Math.min(p.left, 0);
  });
  return sum;
};
