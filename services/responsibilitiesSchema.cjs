// DDL matrycy odpowiedzialności — TEN SAM plik czytają services/db.js
// i scripts/odpowiedzialnosci-import.js (CommonJS nie zaimportuje modułu ESM).
//
// Klucze obce z ON DELETE, bo `admin.js user-delete` kasuje konto przy włączonych
// foreign_keys: opis odchodzi razem z osobą, a cudzy temat, w którym była tylko
// zastępcą, zostaje bez zastępcy.

const RESPONSIBILITIES_DDL = `
    -- Opis osoby (services/responsibilities.js). published = 0 to szkic: widzą go
    -- wyłącznie konta z RESPONSIBILITY_EMAILS, pracownik jeszcze nie.
    CREATE TABLE IF NOT EXISTS ResponsibilityProfiles (
      userID        INTEGER PRIMARY KEY,
      summary       TEXT    NOT NULL DEFAULT '',
      published     INTEGER NOT NULL DEFAULT 0,
      updatedAt     TEXT    NOT NULL,
      updatedBy     INTEGER,
      updatedByName TEXT,
      FOREIGN KEY (userID) REFERENCES Users(id) ON DELETE CASCADE
    );

    -- Jeden temat, za który osoba odpowiada, z opcjonalnym zastępcą.
    CREATE TABLE IF NOT EXISTS Responsibilities (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      userID        INTEGER NOT NULL,
      title         TEXT    NOT NULL,
      description   TEXT    NOT NULL DEFAULT '',
      substituteID  INTEGER,
      position      INTEGER NOT NULL,
      updatedAt     TEXT    NOT NULL,
      updatedBy     INTEGER,
      updatedByName TEXT,
      FOREIGN KEY (userID)       REFERENCES Users(id) ON DELETE CASCADE,
      FOREIGN KEY (substituteID) REFERENCES Users(id) ON DELETE SET NULL
    );
    CREATE INDEX IF NOT EXISTS idx_resp_user       ON Responsibilities(userID, position);
    CREATE INDEX IF NOT EXISTS idx_resp_substitute ON Responsibilities(substituteID);

    -- Schemat zespołu (services/orgChart.js). Grupa bez parentID to kolumna,
    -- z parentID — podgrupa w kolumnie. Głębiej nie schodzimy.
    --
    -- To NIE są sekcje z tabeli Sections: tamte rozstrzygają, kto czyje dane
    -- widzi i na którym kiosku się odbija, a te tylko układają ekran.
    CREATE TABLE IF NOT EXISTS OrgGroups (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      parentID INTEGER,
      name     TEXT    NOT NULL,
      position INTEGER NOT NULL,
      FOREIGN KEY (parentID) REFERENCES OrgGroups(id)
    );

    -- Karta na schemacie. groupID NULL = szczyt (dyrekcja, kierownictwo),
    -- userID NULL = wakat. Jedna osoba może mieć kilka kart (drugi zakres).
    CREATE TABLE IF NOT EXISTS OrgCards (
      id       INTEGER PRIMARY KEY AUTOINCREMENT,
      groupID  INTEGER,
      userID   INTEGER,
      title    TEXT    NOT NULL DEFAULT '',
      note     TEXT    NOT NULL DEFAULT '',
      status   TEXT    NOT NULL DEFAULT '',
      position INTEGER NOT NULL,
      FOREIGN KEY (groupID) REFERENCES OrgGroups(id),
      FOREIGN KEY (userID)  REFERENCES Users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_orgcards_group ON OrgCards(groupID, position);
`;

module.exports = { RESPONSIBILITIES_DDL };
