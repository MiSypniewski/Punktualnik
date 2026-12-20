// Pensje i umowy — stałe i formatowanie wspólne dla serwera i przeglądarki.

export const SALARY_NOTE_MAX = 200;
export const SALARY_MAX = 1000000;

export const CHANGE_KINDS = [
  { value: "podwyzka", label: "Podwyżka" },
  { value: "start", label: "Pensja początkowa" },
  // Znana kwota, o której arkusz nie mówi, że była podwyżką.
  { value: "stan", label: "Stan pensji" },
];

export const CONTRACT_TYPES = [
  { value: "", label: "Nie uzupełniono" },
  { value: "praca", label: "Umowa o pracę" },
  { value: "zlecenie", label: "Umowa zlecenie" },
];

const labelOf = (list, value) => list.find((o) => o.value === value)?.label ?? value;
export const kindLabel = (kind) => labelOf(CHANGE_KINDS, kind);
export const contractLabel = (type) => labelOf(CONTRACT_TYPES, type);

/** 12345 → „12 345 zł”. Ręcznie, bo Intl w pl-PL nie rozdziela liczb czterocyfrowych. */
export const money = (n) => `${String(n).replace(/\B(?=(\d{3})+$)/g, "\u00a0")}\u00a0zł`;

/** „2026-10” → „10.2026” */
export const monthLabel = (month) => month.split("-").reverse().join(".");

/** „2026-10-31” → „31.10.2026” */
const dateLabel = (date) => date.split("-").reverse().join(".");

/** Do kiedy umowa — jednym zwrotem, do wstawienia po kropce albo w polu. */
export const contractTerm = ({ indefinite, endDate, ended }) => {
  if (indefinite) return "na czas nieokreślony";
  if (!endDate) return "data końca nieuzupełniona";
  return `${ended ? "zakończona" : "do"} ${dateLabel(endDate)}`;
};
