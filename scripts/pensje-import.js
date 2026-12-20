#!/usr/bin/env node
/**
 * Jednorazowe wczytanie historii pensji z arkusza i rodzajów umów.
 *
 *   node scripts/pensje-import.js <plik.xlsx> --zlecenie <e-mail,e-mail,…>            # tylko sprawdź
 *   node scripts/pensje-import.js <plik.xlsx> --zlecenie <e-mail,e-mail,…> --zapisz   # zapisz
 *
 * Konta z --zlecenie dostają umowę zlecenie, pozostałe CZYNNE konta (bez kiosków)
 * umowę o pracę. Dat końca umów arkusz nie zawiera — uzupełnia się je w aplikacji.
 *
 * Skrypt NICZEGO NIE NADPISUJE: pomija osobę, która ma już historię pensji, i osobę,
 * która ma już wpisaną umowę. Kwot nie wypisuje, żeby nie zostały w historii terminala.
 */
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const ExcelJS = require("exceljs");
const { RESPONSIBILITIES_DDL } = require("../services/responsibilitiesSchema.cjs");
const { SALARIES_DDL } = require("../services/salariesSchema.cjs");

require("@next/env").loadEnvConfig(process.cwd(), false, { info() {}, error: console.error });

const die = (message) => {
  console.error(`Błąd: ${message}`);
  process.exit(1);
};

const args = process.argv.slice(2);
const save = args.includes("--zapisz");
const at = args.indexOf("--zlecenie");
const file = args[0];
if (!file || file.startsWith("--") || at === -1 || !args[at + 1] || args[at + 1].startsWith("--")) {
  die("użycie: node scripts/pensje-import.js <plik.xlsx> --zlecenie <e-mail,e-mail,…> [--zapisz]");
}
const mandates = args[at + 1].split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);

// Ta sama domyślna ścieżka co w services/db.js i scripts/admin.js.
const dbPath = process.env.SQLITE_PATH || path.join(process.cwd(), "data", "punktualnik.sqlite");
if (!fs.existsSync(dbPath)) die(`nie ma bazy ${dbPath}`);
if (!fs.existsSync(file)) die(`nie ma pliku ${file}`);

const KINDS = { "pensja początkowa": "start", podwyżka: "podwyzka", pensja: "stan" };
const MOVED_NOTE = "w arkuszu kwota stała w kolumnie brutto";

const plain = (cell) => (cell.value && typeof cell.value === "object" && "formula" in cell.value ? cell.value.result : cell.value);

// W arkuszu miesiąc bywa tekstem „10.2025” albo datą 2026-10-01.
const toMonth = (value) => {
  if (value instanceof Date) return value.toISOString().slice(0, 7);
  const m = /^(0[1-9]|1[0-2])\.(\d{4})$/.exec(String(value ?? "").trim());
  return m ? `${m[2]}-${m[1]}` : null;
};

const toAmount = (value, where) => {
  if (value === null || value === undefined || value === "") return null;
  if (!Number.isInteger(value) || value <= 0) throw new Error(`${where}: „${value}” to nie kwota w pełnych złotych`);
  return value;
};

/** Arkusz → [{name, rows}]. Osobę otwiera wiersz „Imię Nazwisko — stanowisko”. */
const readSheet = (sheet) => {
  const people = [];
  sheet.eachRow((row, n) => {
    const first = plain(row.getCell(1));
    const label = String(first ?? "").trim();
    const heading = /^(.+?)\s+—\s+/.exec(label);
    if (heading) return people.push({ name: heading[1].trim(), rows: [] });
    if (!label || label === "Data" || label.startsWith("Łączny wzrost")) return;

    const note = String(plain(row.getCell(6)) ?? "").trim();
    const person = people[people.length - 1];
    if (label === "plan") return console.log(`${person.name}: pomijam wiersz „plan” (${note}).`);

    const month = toMonth(first);
    const kind = KINDS[note];
    if (!person || !month || !kind) throw new Error(`wiersz ${n}: nie rozumiem daty albo uwagi („${label}”, „${note}”)`);
    person.rows.push({
      month,
      kind,
      net: toAmount(plain(row.getCell(2)), `B${n}`),
      gross: toAmount(plain(row.getCell(3)), `C${n}`),
      raiseNet: toAmount(plain(row.getCell(4)), `D${n}`),
      note: "",
    });
  });
  // Samo „brutto” równe NETTO z następnego wiersza to kwota wpisana nie w tę kolumnę.
  people.forEach((p) =>
    p.rows.forEach((r, i) => {
      if (r.net === null && r.gross !== null && r.gross === p.rows[i + 1]?.net) {
        Object.assign(r, { net: r.gross, gross: null, note: MOVED_NOTE });
        console.log(`${p.name}, ${r.month}: ${MOVED_NOTE}, zapisuję jako netto.`);
      }
      if (r.net === null && r.gross === null) throw new Error(`${p.name}, ${r.month}: brak kwoty`);
    })
  );
  return people;
};

const run = (db, people) => {
  db.exec(RESPONSIBILITIES_DDL);
  db.exec(SALARIES_DDL);
  const users = db.prepare(`SELECT id, name, surname, email, isActive FROM Users WHERE role <> 'editor'`).all();
  const full = (u) => `${u.name} ${u.surname}`;
  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" });

  const hasHistory = db.prepare(`SELECT 1 FROM SalaryChanges WHERE userID = ?`);
  const insert = db.prepare(
    `INSERT INTO SalaryChanges (userID, month, kind, net, gross, raiseNet, note, updatedAt, updatedByName)
     VALUES (@userID, @month, @kind, @net, @gross, @raiseNet, @note, @stamp, 'import')`
  );
  console.log("\nHistoria pensji:");
  const covered = new Set();
  for (const p of people) {
    const matches = users.filter((u) => full(u).toLowerCase() === p.name.toLowerCase());
    if (matches.length !== 1) throw new Error(`„${p.name}”: pasujących kont ${matches.length}, potrzebne dokładnie jedno`);
    const [user] = matches;
    covered.add(user.id);
    if (hasHistory.get(user.id)) {
      console.log(`  ${p.name}: ma już historię, pomijam.`);
      continue;
    }
    p.rows.forEach((r) => insert.run({ userID: user.id, stamp, ...r }));
    console.log(`  ${p.name}: wpisy ${p.rows.length}${user.isActive ? "" : " (konto nieaktywne)"}.`);
  }

  const unknown = mandates.filter((e) => !users.some((u) => u.email.toLowerCase() === e));
  if (unknown.length > 0) throw new Error(`nie ma kont: ${unknown.join(", ")}`);
  const insertContract = db.prepare(
    `INSERT INTO EmploymentContracts (userID, type, updatedAt, updatedByName) VALUES (?, ?, ?, 'import')
     ON CONFLICT(userID) DO NOTHING`
  );
  console.log("\nUmowy:");
  for (const u of users) {
    const mandate = mandates.includes(u.email.toLowerCase());
    if (!u.isActive && !mandate) continue;
    const { changes } = insertContract.run(u.id, mandate ? "zlecenie" : "praca", stamp);
    console.log(`  ${full(u)}: ${changes ? (mandate ? "umowa zlecenie" : "umowa o pracę") : "ma już umowę, pomijam"}.`);
  }

  const missing = users.filter((u) => u.isActive && !covered.has(u.id) && !hasHistory.get(u.id));
  if (missing.length > 0) console.log(`\nCzynne konta bez pensji: ${missing.map(full).join(", ")}.`);
};

const main = async () => {
  const book = new ExcelJS.Workbook();
  await book.xlsx.readFile(file);
  const people = readSheet(book.worksheets[0]);

  const db = new Database(dbPath);
  db.pragma("busy_timeout = 10000");
  db.pragma("foreign_keys = ON");
  // Próba idzie tą samą drogą co zapis, tylko kończy się wycofaniem.
  db.exec("BEGIN IMMEDIATE");
  try {
    run(db, people);
    db.exec(save ? "COMMIT" : "ROLLBACK");
  } catch (error) {
    db.exec("ROLLBACK");
    throw error;
  }
  db.close();
  console.log(save ? `\nZapisano w ${dbPath}.` : "\nTo była próba, nic nie zapisano. Zapis: dopisz --zapisz");
};

main().catch((error) => die(`${error.message} — nic nie zapisano`));
