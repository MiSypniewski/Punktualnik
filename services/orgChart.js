import db from "./db";
import { findPerson, listPeople, responsibilitiesByUser, shiftWithin } from "./responsibilities";
import { CARD_NOTE_MAX, CARD_STATUSES, CARD_TITLE_MAX, GROUP_NAME_MAX } from "../utils/responsibilities";

// Układ schematu zespołu: kolumny, podgrupy i karty. Same obowiązki siedzą
// w services/responsibilities.js i wiszą na osobie, nie na karcie — przeniesienie
// karty do innej grupy niczego w nich nie zmienia.

const stmtGroups = db.prepare(`SELECT id, parentID, name FROM OrgGroups ORDER BY position, id`);
const stmtGroup = db.prepare(`SELECT id, parentID, name FROM OrgGroups WHERE id = ?`);
const stmtCards = db.prepare(`SELECT id, groupID, userID, title, note, status FROM OrgCards ORDER BY position, id`);
const stmtCard = db.prepare(`SELECT id, groupID, userID FROM OrgCards WHERE id = ?`);

const stmtInsertGroup = db.prepare(
  `INSERT INTO OrgGroups (parentID, name, position)
   VALUES (@parentID, @name, (SELECT COALESCE(MAX(position), 0) + 1 FROM OrgGroups WHERE parentID IS @parentID))`
);
const stmtRenameGroup = db.prepare(`UPDATE OrgGroups SET name = ? WHERE id = ?`);
const stmtDeleteGroup = db.prepare(`DELETE FROM OrgGroups WHERE id = ?`);
const stmtPlaceGroup = db.prepare(`UPDATE OrgGroups SET position = ? WHERE id = ?`);

const NEXT_CARD = `(SELECT COALESCE(MAX(position), 0) + 1 FROM OrgCards WHERE groupID IS @groupID)`;
const stmtInsertCard = db.prepare(
  `INSERT INTO OrgCards (groupID, userID, title, note, status, position)
   VALUES (@groupID, @userID, @title, @note, @status, ${NEXT_CARD})`
);
// Karta przeniesiona do innej grupy ląduje na jej końcu, poprawiona na miejscu
// zachowuje kolejność.
const stmtUpdateCard = db.prepare(
  `UPDATE OrgCards SET userID = @userID, title = @title, note = @note, status = @status,
          position = CASE WHEN groupID IS @groupID THEN position ELSE ${NEXT_CARD} END,
          groupID = @groupID
    WHERE id = @id`
);
const stmtDeleteCard = db.prepare(`DELETE FROM OrgCards WHERE id = ?`);
const stmtPlaceCard = db.prepare(`UPDATE OrgCards SET position = ? WHERE id = ?`);

const byID = (stmt, id) => (/^\d+$/.test(String(id ?? "")) ? stmt.get(Number(id)) || null : null);
export const getGroup = (id) => byID(stmtGroup, id);
export const getCard = (id) => byID(stmtCard, id);

/**
 * Cały schemat gotowy do narysowania.
 * `unplaced` to czynne konta bez karty: nowa osoba ma być widoczna od razu,
 * a nie dopiero wtedy, gdy ktoś zauważy jej brak.
 */
export const getChart = () => {
  const people = listPeople();
  const person = new Map(people.map((p) => [p.id, p]));
  const duties = responsibilitiesByUser();

  const face = (p) => {
    const { topics = [], published = false } = duties[p.id] ?? {};
    return {
      userID: p.id,
      name: `${p.name} ${p.surname}`,
      isActive: Boolean(p.isActive),
      published,
      topics,
      uncovered: topics.filter((t) => !t.substituteName).length,
    };
  };

  const cards = stmtCards.all().map((c) => ({ ...c, person: person.has(c.userID) ? face(person.get(c.userID)) : null }));
  const cardsOf = (groupID) => cards.filter((c) => c.groupID === groupID);
  const groups = stmtGroups.all();
  const tree = (parentID) =>
    groups
      .filter((g) => g.parentID === parentID)
      .map((g) => ({ id: g.id, name: g.name, cards: cardsOf(g.id), groups: tree(g.id) }));

  const placed = new Set(cards.map((c) => c.userID));
  return {
    top: cardsOf(null),
    columns: tree(null),
    unplaced: people.filter((p) => p.isActive && !placed.has(p.id)).map(face),
  };
};

// --- zmiany -----------------------------------------------------------------

export const createGroup = ({ parentID, name }) => stmtInsertGroup.run({ parentID, name });
export const renameGroup = (id, name) => stmtRenameGroup.run(name, Number(id));

/** Tylko pusta grupa — kasowanie z zawartością zgubiłoby ludzi ze schematu. */
export const deleteGroup = (group) => {
  const busy =
    stmtCards.all().some((c) => c.groupID === group.id) || stmtGroups.all().some((g) => g.parentID === group.id);
  if (busy) return false;
  stmtDeleteGroup.run(group.id);
  return true;
};

export const moveGroup = (group, direction) =>
  shiftWithin(
    stmtGroups.all().filter((g) => g.parentID === group.parentID).map((g) => g.id),
    group.id,
    direction,
    stmtPlaceGroup
  );

export const createCard = (fields) => stmtInsertCard.run(fields);
export const updateCard = (id, fields) => stmtUpdateCard.run({ id: Number(id), ...fields });
export const deleteCard = (id) => stmtDeleteCard.run(Number(id));
export const moveCard = (card, direction) =>
  shiftWithin(
    stmtCards.all().filter((c) => c.groupID === card.groupID).map((c) => c.id),
    card.id,
    direction,
    stmtPlaceCard
  );

// --- wejście z żądań --------------------------------------------------------

const text = (value) => String(value ?? "").trim();
const blank = (value) => value === null || value === undefined || value === "";

export const parseGroupName = (input) => {
  const name = text(input?.name);
  if (!name) return { error: "Podaj nazwę grupy." };
  if (name.length > GROUP_NAME_MAX) return { error: `Nazwa grupy może mieć najwyżej ${GROUP_NAME_MAX} znaków.` };
  return { name };
};

export const parseNewGroup = (input) => {
  const named = parseGroupName(input);
  if (named.error) return named;
  if (blank(input?.parentID)) return { ...named, parentID: null };
  const parent = getGroup(input.parentID);
  if (!parent) return { error: "Nie ma takiej kolumny." };
  if (parent.parentID !== null) return { error: "Podgrupa nie może mieć własnych podgrup." };
  return { ...named, parentID: parent.id };
};

export const parseCard = (input, current = null) => {
  const title = text(input?.title);
  const note = text(input?.note);
  const status = text(input?.status);
  if (title.length > CARD_TITLE_MAX) return { error: `Rola może mieć najwyżej ${CARD_TITLE_MAX} znaków.` };
  if (note.length > CARD_NOTE_MAX) return { error: `Uwaga może mieć najwyżej ${CARD_NOTE_MAX} znaków.` };
  if (!CARD_STATUSES.some((s) => s.value === status)) return { error: "Nieznane oznaczenie karty." };

  const group = blank(input?.groupID) ? null : getGroup(input.groupID);
  if (!blank(input?.groupID) && !group) return { error: "Nie ma takiej grupy." };

  const person = blank(input?.userID) ? null : findPerson(input.userID);
  if (!blank(input?.userID) && !person) return { error: "Nie ma takiego pracownika." };
  if (person && !person.isActive && person.id !== current?.userID) {
    return { error: "Konto tej osoby jest nieaktywne." };
  }
  if (!person && !title) return { error: "Wakat musi mieć opisaną rolę." };

  return { groupID: group?.id ?? null, userID: person?.id ?? null, title, note, status };
};
