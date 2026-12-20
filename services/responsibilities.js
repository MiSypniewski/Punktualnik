import db from "./db";
import { getActiveToken } from "./session";
import { canManageResponsibilities } from "./roles";
import { now as appNow, TS_FORMAT } from "./workday";
import { SUMMARY_MAX, TOPIC_TEXT_MAX, TOPIC_TITLE_MAX } from "../utils/responsibilities";

// Matryca odpowiedzialności: kto za co odpowiada i kto go w tym zastępuje.
//
// Całość widzą i zmieniają wyłącznie konta z canManageResponsibilities. Zasięg
// sekcyjny (services/scope.js) celowo tu nie działa: to rozpiska całego zespołu.
// Pracownik czyta swój opis przez ownResponsibilities i tylko po udostępnieniu.

const stamp = () => appNow().format(TS_FORMAT);
const signature = (by) => ({ updatedAt: stamp(), updatedBy: by.id, updatedByName: by.name });

// Bez kiosków: konto współdzielone nie odpowiada za nic.
const stmtPeople = db.prepare(
  `SELECT id, name, surname, section, isActive FROM Users WHERE role <> 'editor' ORDER BY surname, name`
);
const stmtProfile = db.prepare(`SELECT * FROM ResponsibilityProfiles WHERE userID = ?`);
const stmtPublished = db.prepare(`SELECT userID, published FROM ResponsibilityProfiles`);

const TOPICS = `SELECT r.id, r.userID, r.title, r.description, r.substituteID,
                       s.name || ' ' || s.surname AS substituteName,
                       s.isActive AS substituteActive
                  FROM Responsibilities r
                  LEFT JOIN Users s ON s.id = r.substituteID`;
const stmtTopicsOf = db.prepare(`${TOPICS} WHERE r.userID = ? ORDER BY r.position, r.id`);
const stmtTopicsAll = db.prepare(`${TOPICS} ORDER BY r.userID, r.position, r.id`);
const stmtTopic = db.prepare(`SELECT id, userID, substituteID FROM Responsibilities WHERE id = ?`);
const stmtCovers = db.prepare(
  `SELECT r.id, r.title, r.userID, u.name || ' ' || u.surname AS ownerName
     FROM Responsibilities r JOIN Users u ON u.id = r.userID
    WHERE r.substituteID = ? AND u.isActive = 1
    ORDER BY u.surname, u.name, r.position`
);

const stmtSaveProfile = db.prepare(
  `INSERT INTO ResponsibilityProfiles (userID, summary, published, updatedAt, updatedBy, updatedByName)
   VALUES (@userID, @summary, @published, @updatedAt, @updatedBy, @updatedByName)
   ON CONFLICT(userID) DO UPDATE SET summary = excluded.summary, published = excluded.published,
     updatedAt = excluded.updatedAt, updatedBy = excluded.updatedBy, updatedByName = excluded.updatedByName`
);
const stmtInsertTopic = db.prepare(
  `INSERT INTO Responsibilities (userID, title, description, substituteID, position, updatedAt, updatedBy, updatedByName)
   VALUES (@userID, @title, @description, @substituteID,
           (SELECT COALESCE(MAX(position), 0) + 1 FROM Responsibilities WHERE userID = @userID),
           @updatedAt, @updatedBy, @updatedByName)`
);
const stmtUpdateTopic = db.prepare(
  `UPDATE Responsibilities SET title = @title, description = @description, substituteID = @substituteID,
          updatedAt = @updatedAt, updatedBy = @updatedBy, updatedByName = @updatedByName
    WHERE id = @id`
);
const stmtDeleteTopic = db.prepare(`DELETE FROM Responsibilities WHERE id = ?`);
const stmtPlaceTopic = db.prepare(`UPDATE Responsibilities SET position = ? WHERE id = ?`);

export const listPeople = () => stmtPeople.all();

/** Osoba, którą wolno opisać, albo null. Kiosk i nieznane konto dają to samo. */
export const findPerson = (id) =>
  /^\d+$/.test(String(id ?? "")) ? listPeople().find((p) => p.id === Number(id)) || null : null;

export const getTopic = (id) => (/^\d+$/.test(String(id ?? "")) ? stmtTopic.get(Number(id)) || null : null);

/** Temat ma działające zastępstwo tylko wtedy, gdy konto zastępcy jest czynne. */
const isCovered = (topic) => Boolean(topic.substituteID && topic.substituteActive);

/** Komplet danych ekranu osoby — także odpowiedź każdej zmiany, żeby ekran nie pytał drugi raz. */
export const getPersonSheet = (userID) => {
  const profile = stmtProfile.get(Number(userID));
  return {
    summary: profile?.summary ?? "",
    published: Boolean(profile?.published),
    updatedAt: profile?.updatedAt ?? null,
    updatedByName: profile?.updatedByName ?? null,
    topics: stmtTopicsOf.all(Number(userID)),
    covers: stmtCovers.all(Number(userID)),
  };
};

/**
 * Opis do pokazania samemu pracownikowi. Szkic daje null — i nic więcej: ani
 * liczby tematów, ani daty, ani listy osób, które ma zastępować.
 */
export const ownResponsibilities = (userID) => {
  const { published, summary, topics } = getPersonSheet(userID);
  if (!published) return null;
  return {
    summary,
    topics: topics.map(({ id, title, description, substituteName, substituteActive }) => ({
      id,
      title,
      description,
      substituteName: substituteActive ? substituteName : null,
    })),
  };
};

/** Tematy i stan udostępnienia całego zespołu: userID → {published, topics}. */
export const responsibilitiesByUser = () => {
  const map = {};
  const entry = (id) => (map[id] ??= { published: false, topics: [] });
  stmtPublished.all().forEach((p) => (entry(p.userID).published = Boolean(p.published)));
  stmtTopicsAll.all().forEach((t) =>
    entry(t.userID).topics.push({
      id: t.id,
      title: t.title,
      substituteName: isCovered(t) ? t.substituteName : null,
    })
  );
  return map;
};

// --- zmiany -----------------------------------------------------------------

/** Nieprzysłane pole zostaje bez zmian. */
export const saveProfile = (userID, { summary, published }, by) => {
  const current = getPersonSheet(userID);
  stmtSaveProfile.run({
    userID: Number(userID),
    summary: summary ?? current.summary,
    published: (published ?? current.published) ? 1 : 0,
    ...signature(by),
  });
};

export const createTopic = (userID, fields, by) =>
  stmtInsertTopic.run({ userID: Number(userID), ...fields, ...signature(by) });

export const updateTopic = (id, fields, by) => stmtUpdateTopic.run({ id: Number(id), ...fields, ...signature(by) });

export const deleteTopic = (id) => stmtDeleteTopic.run(Number(id));

/**
 * Zamienia element z sąsiadem i numeruje całe rodzeństwo od nowa, więc dziury
 * po usuniętych i powtórzone pozycje prostują się same.
 * @param {number[]} ids rodzeństwo w bieżącej kolejności
 */
export const shiftWithin = (ids, id, direction, place) => {
  const from = ids.indexOf(Number(id));
  const to = direction === "up" ? from - 1 : from + 1;
  if (from === -1 || to < 0 || to >= ids.length) return;
  const next = [...ids];
  [next[from], next[to]] = [next[to], next[from]];
  db.transaction(() => next.forEach((sibling, i) => place.run(i + 1, sibling)))();
};

export const moveTopic = (topic, direction) =>
  shiftWithin(stmtTopicsOf.all(topic.userID).map((t) => t.id), topic.id, direction, stmtPlaceTopic);

// --- wejście z żądań --------------------------------------------------------

const text = (value) => String(value ?? "").trim();

/** @returns {{title, description, substituteID}|{error: string}} */
export const parseTopic = (input, ownerID, current = null) => {
  const title = text(input?.title);
  const description = text(input?.description);
  if (!title) return { error: "Podaj nazwę tematu." };
  if (title.length > TOPIC_TITLE_MAX) return { error: `Nazwa tematu może mieć najwyżej ${TOPIC_TITLE_MAX} znaków.` };
  if (description.length > TOPIC_TEXT_MAX) return { error: `Opis może mieć najwyżej ${TOPIC_TEXT_MAX} znaków.` };

  const raw = input?.substituteID;
  if (raw === null || raw === undefined || raw === "") return { title, description, substituteID: null };

  const substitute = findPerson(raw);
  if (!substitute) return { error: "Nie ma takiej osoby do zastępstwa." };
  if (substitute.id === Number(ownerID)) return { error: "Nikt nie może zastępować samego siebie." };
  // Dotychczasowy zastępca, którego konto wygasło, nie blokuje poprawki samego opisu.
  if (!substitute.isActive && substitute.id !== current?.substituteID) {
    return { error: "Konto tej osoby jest nieaktywne, więc nie może być zastępcą." };
  }
  return { title, description, substituteID: substitute.id };
};

/** @returns {{summary?: string, published?: boolean}|{error: string}} */
export const parseProfile = (input) => {
  const out = {};
  if (input?.summary !== undefined) {
    out.summary = text(input.summary);
    if (out.summary.length > SUMMARY_MAX) return { error: `Opis roli może mieć najwyżej ${SUMMARY_MAX} znaków.` };
  }
  if (input?.published !== undefined) {
    if (typeof input.published !== "boolean") return { error: "Nieprawidłowa wartość udostępnienia." };
    out.published = input.published;
  }
  if (Object.keys(out).length === 0) return { error: "Brak zmian do zapisania." };
  return out;
};

/**
 * Wspólna bramka tras /api/odpowiedzialnosci. Zwraca podpis zalogowanego albo
 * null, gdy odpowiedź (401/403/405) została już wysłana.
 * `allowed` podmienia listę uprawnionych — używa tego services/salaries.js.
 */
export const requireEditor = async (req, res, methods, allowed = canManageResponsibilities) => {
  const token = await getActiveToken(req);
  if (!token) {
    res.status(401).json({ error: "not_authorized" });
    return null;
  }
  if (!allowed(token)) {
    res.status(403).json({ error: "permission_denied" });
    return null;
  }
  if (!methods.includes(req.method)) {
    res.setHeader("Allow", methods.join(", "));
    res.status(405).json({ error: "method_not_allowed" });
    return null;
  }
  return { id: Number(token.userID), name: token.name };
};
