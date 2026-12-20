// Stałe matrycy odpowiedzialności wspólne dla serwera i przeglądarki — import
// z services/ wciągnąłby do bundla klienta better-sqlite3.

export const SUMMARY_MAX = 600;
export const TOPIC_TITLE_MAX = 120;
export const TOPIC_TEXT_MAX = 1000;
export const GROUP_NAME_MAX = 80;
export const CARD_TITLE_MAX = 160;
export const CARD_NOTE_MAX = 200;

// Oznaczenie karty na schemacie. Pusty klucz = zwykła karta.
export const CARD_STATUSES = [
  { value: "", label: "Brak oznaczenia" },
  { value: "nowy", label: "Nowy etat" },
  { value: "przeniesiony", label: "Zmiana stanowiska" },
  { value: "drugi", label: "Drugi zakres" },
];

/** Wybór formy: 1 osoba, 2 osoby, 5 osób. */
export const plural = (n, one, few, many) => {
  if (n === 1) return one;
  const d = n % 10;
  const h = n % 100;
  return d >= 2 && d <= 4 && (h < 12 || h > 14) ? few : many;
};

/** Zmiana w /api/odpowiedzialnosci; zwraca świeży stan albo rzuca z komunikatem dla człowieka. */
export const sendChange = async (path, method, payload) => {
  const res = await fetch(`/api/odpowiedzialnosci/${path}`, {
    method,
    headers: { "Content-Type": "application/json" },
    body: payload ? JSON.stringify(payload) : undefined,
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.message || "Nie udało się zapisać zmiany. Odśwież stronę i spróbuj ponownie.");
  return body;
};
