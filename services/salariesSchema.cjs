// DDL pensji i umów — TEN SAM plik czytają services/db.js i scripts/pensje-import.js
// (CommonJS nie zaimportuje modułu ESM). ON DELETE CASCADE z tego samego powodu co
// w responsibilitiesSchema.cjs: `admin.js user-delete` kasuje konto przy włączonych
// foreign_keys.

const SALARIES_DDL = `
    -- Historia wynagrodzenia (services/salaries.js): stan OD danego miesiąca.
    -- Kwoty miesięczne w pełnych złotych. net albo gross bywa puste, bo arkusz
    -- źródłowy nie zawsze ma obie. raiseNet to kwota podwyżki NETTO wpisana ręcznie:
    -- nie zawsze równa różnicy net, bo tę zmieniały też podatki.
    CREATE TABLE IF NOT EXISTS SalaryChanges (
      id            INTEGER PRIMARY KEY AUTOINCREMENT,
      userID        INTEGER NOT NULL,
      month         TEXT    NOT NULL,
      kind          TEXT    NOT NULL,
      net           INTEGER,
      gross         INTEGER,
      raiseNet      INTEGER,
      note          TEXT    NOT NULL DEFAULT '',
      updatedAt     TEXT    NOT NULL,
      updatedBy     INTEGER,
      updatedByName TEXT,
      UNIQUE (userID, month),
      FOREIGN KEY (userID) REFERENCES Users(id) ON DELETE CASCADE
    );

    -- Umowa. endDate puste i indefinite = 0 znaczy „nie uzupełniono”, a nie
    -- „bezterminowa” — to rozróżnienie ma być widoczne na ekranie.
    CREATE TABLE IF NOT EXISTS EmploymentContracts (
      userID        INTEGER PRIMARY KEY,
      type          TEXT    NOT NULL DEFAULT '',
      indefinite    INTEGER NOT NULL DEFAULT 0,
      endDate       TEXT,
      updatedAt     TEXT    NOT NULL,
      updatedBy     INTEGER,
      updatedByName TEXT,
      FOREIGN KEY (userID) REFERENCES Users(id) ON DELETE CASCADE
    );
`;

module.exports = { SALARIES_DDL };
