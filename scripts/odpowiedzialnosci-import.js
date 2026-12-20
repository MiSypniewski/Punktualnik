#!/usr/bin/env node
/**
 * Jednorazowe wczytanie schematu zespołu i pierwszych opisów odpowiedzialności.
 *
 *   node scripts/odpowiedzialnosci-import.js <plik.json>           # tylko sprawdź
 *   node scripts/odpowiedzialnosci-import.js <plik.json> --zapisz  # zapisz
 *
 * Plik zawiera dane o pracownikach, więc trzymamy go w data/ (poza repozytorium).
 * Osoby rozpoznajemy po adresie e-mail, nie po id.
 *
 * Skrypt NICZEGO NIE NADPISUJE: pomija osobę, która ma już opis albo choć jeden
 * temat, i pomija schemat, jeśli jest w nim cokolwiek. Ponowne uruchomienie nie
 * zniszczy więc redakcji zrobionej w aplikacji. Wczytane opisy są szkicami —
 * pracownik zobaczy swój dopiero po udostępnieniu na jego stronie.
 */
const fs = require("fs");
const path = require("path");
const Database = require("better-sqlite3");
const { RESPONSIBILITIES_DDL } = require("../services/responsibilitiesSchema.cjs");

require("@next/env").loadEnvConfig(process.cwd(), false, { info() {}, error: console.error });

const die = (message) => {
  console.error(`Błąd: ${message}`);
  process.exit(1);
};

const [file, flag] = process.argv.slice(2);
if (!file || (flag && flag !== "--zapisz")) {
  die("użycie: node scripts/odpowiedzialnosci-import.js <plik.json> [--zapisz]");
}
const save = flag === "--zapisz";

// Ta sama domyślna ścieżka co w services/db.js i scripts/admin.js.
const dbPath = process.env.SQLITE_PATH || path.join(process.cwd(), "data", "punktualnik.sqlite");
if (!fs.existsSync(dbPath)) die(`nie ma bazy ${dbPath}`);

const seed = JSON.parse(fs.readFileSync(file, "utf8"));
const db = new Database(dbPath);
db.pragma("busy_timeout = 10000");
db.pragma("foreign_keys = ON");

const run = () => {
  db.exec(RESPONSIBILITIES_DDL);

  const findUser = db.prepare(`SELECT id, name, surname FROM Users WHERE email = ? COLLATE NOCASE AND role <> 'editor'`);
  const count = (sql, ...args) => db.prepare(sql).get(...args).n;
  const userID = (email) => {
    if (!email) return null;
    const user = findUser.get(email);
    if (!user) throw new Error(`nie ma konta ${email}`);
    return user.id;
  };

  const layoutBusy = count(`SELECT (SELECT COUNT(*) FROM OrgGroups) + (SELECT COUNT(*) FROM OrgCards) AS n`) > 0;
  if (layoutBusy) {
    console.log("Schemat zespołu: już istnieje, pomijam.");
  } else {
    const insertGroup = db.prepare(`INSERT INTO OrgGroups (parentID, name, position) VALUES (?, ?, ?)`);
    const insertCard = db.prepare(
      `INSERT INTO OrgCards (groupID, userID, title, note, status, position) VALUES (?, ?, ?, ?, ?, ?)`
    );
    let cards = 0;
    const addCards = (groupID, list = []) =>
      list.forEach((c, i) => {
        insertCard.run(groupID, userID(c.email), c.title || "", c.note || "", c.status || "", i + 1);
        cards += 1;
      });
    const addGroups = (parentID, list = []) =>
      list.forEach((g, i) => {
        const id = insertGroup.run(parentID, g.name, i + 1).lastInsertRowid;
        addCards(id, g.cards);
        addGroups(id, g.groups);
      });
    addCards(null, seed.top);
    addGroups(null, seed.columns);
    console.log(`Schemat zespołu: ${cards} kart.`);
  }

  const stamp = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Warsaw" });
  const insertProfile = db.prepare(
    `INSERT INTO ResponsibilityProfiles (userID, summary, published, updatedAt, updatedByName) VALUES (?, ?, 0, ?, 'import')`
  );
  const insertTopic = db.prepare(
    `INSERT INTO Responsibilities (userID, title, description, position, updatedAt, updatedByName)
     VALUES (?, ?, ?, ?, ?, 'import')`
  );
  for (const person of seed.people || []) {
    const id = userID(person.email);
    const { name, surname } = findUser.get(person.email);
    const busy = count(
      `SELECT (SELECT COUNT(*) FROM Responsibilities WHERE userID = @id)
            + (SELECT COUNT(*) FROM ResponsibilityProfiles WHERE userID = @id) AS n`,
      { id }
    );
    if (busy > 0) {
      console.log(`${name} ${surname}: ma już opis, pomijam.`);
      continue;
    }
    insertProfile.run(id, person.summary || "", stamp);
    person.topics.forEach((t, i) => insertTopic.run(id, t.title, t.description || "", i + 1, stamp));
    console.log(`${name} ${surname}: tematy ${person.topics.length}.`);
  }
};

// Próba przechodzi DOKŁADNIE tę samą drogę co zapis, tylko kończy się wycofaniem —
// nie ma więc drugiej wersji sprawdzeń, która mogłaby się rozjechać z pierwszą.
db.exec("BEGIN IMMEDIATE");
try {
  run();
  db.exec(save ? "COMMIT" : "ROLLBACK");
} catch (error) {
  db.exec("ROLLBACK");
  die(`${error.message} — nic nie zapisano`);
}
db.close();
console.log(save ? `\nZapisano w ${dbPath}.` : "\nTo była próba, nic nie zapisano. Zapis: dopisz --zapisz");
