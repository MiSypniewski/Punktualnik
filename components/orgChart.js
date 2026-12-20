import { useState } from "react";
import Link from "next/link";
import classNames from "classnames";
import Badge from "./ui/badge";
import Button, { IconButton } from "./ui/button";
import Field, { Input, Select } from "./ui/field";
import UserOptions from "./ui/userOptions";
import { ArrowDownIcon, ArrowUpIcon, PencilIcon, TrashIcon } from "./ui/icons";
import { contractLabel, contractTerm, money, monthLabel } from "../utils/salaries";
import { CARD_NOTE_MAX, CARD_STATUSES, CARD_TITLE_MAX, GROUP_NAME_MAX, plural } from "../utils/responsibilities";

// Schemat zespołu: szczyt, pod nim kolumny, w kolumnach karty albo podgrupy.
//
// Oznaczenia kart nie używają bursztynu, choć „nowy etat” aż się o niego prosi:
// bursztyn znaczy w tej aplikacji wyłącznie „teraz” (README, System wizualny).
const CARD_TONES = {
  "": { box: "bg-surface border-line" },
  nowy: { box: "bg-accent-soft border-accent-strong/60 border-dashed", badge: "accent" },
  przeniesiony: { box: "bg-surface border-ok/60", badge: "ok" },
  drugi: { box: "bg-raised border-line-strong", badge: "neutral" },
};

const statusLabel = (status) => CARD_STATUSES.find((s) => s.value === status)?.label;

const Topics = ({ topics }) => (
  <ul className="mt-2 pt-2 border-t border-line space-y-1.5">
    {topics.map((t) => (
      <li key={t.id} className="text-xs leading-snug">
        {t.title}
        <span className={classNames("block", t.substituteName ? "text-muted" : "text-danger-strong")}>
          {t.substituteName ? `zastępuje: ${t.substituteName}` : "bez zastępcy"}
        </span>
      </li>
    ))}
  </ul>
);

// Stan opisu jednym wierszem: ile tematów, ile bez zastępcy, czy to jeszcze szkic.
const Coverage = ({ person }) => {
  const n = person.topics.length;
  return (
    <p className="mt-1.5 text-xs text-muted">
      {n === 0 ? "brak opisu" : `${n} ${plural(n, "temat", "tematy", "tematów")}`}
      {n > 0 && (person.uncovered > 0 ? ` · bez zastępcy: ${person.uncovered}` : " · zastępstwa ustalone")}
      {n > 0 && !person.published && " · szkic"}
    </p>
  );
};

const Pay = ({ pay }) => {
  const { current, lastRaise, contract } = pay ?? {};
  // Brutto pierwsze, bo przy części najnowszych wpisów netto nie jest znane.
  const amounts = current
    ? [current.gross && `${money(current.gross)} brutto`, current.net && `${money(current.net)} netto`].filter(Boolean)
    : [];
  return (
    <div className="mt-2 pt-2 border-t border-line text-xs leading-snug text-muted space-y-0.5">
      {current ? (
        <>
          <p className="font-mono text-sm font-semibold text-body">{amounts[0]}</p>
          {amounts[1] && <p className="font-mono">{amounts[1]}</p>}
          <p>
            {lastRaise ? `ostatnia podwyżka: ${monthLabel(lastRaise.month)}` : `od ${monthLabel(current.month)}, bez podwyżki`}
          </p>
        </>
      ) : (
        <p>brak danych o pensji</p>
      )}
      {contract?.type ? (
        <p className={contract.ended ? "text-danger-strong" : undefined}>
          {contractLabel(contract.type).toLowerCase()} · {contractTerm(contract)}
        </p>
      ) : (
        <p>umowa nieuzupełniona</p>
      )}
    </div>
  );
};

const CardBody = ({ card, showTopics, centered, pay }) => {
  const { person } = card;
  // Druga karta tej samej osoby nie powtarza jej tematów.
  const main = person && card.status !== "drugi";
  return (
    <>
      <p className={classNames("font-semibold leading-snug", centered && "text-lg")}>{person ? person.name : "Wakat"}</p>
      {card.title && <p className="mt-0.5 text-sm text-muted leading-snug">{card.title}</p>}
      {card.note && <p className="mt-1 font-mono text-xs text-muted leading-snug">{card.note}</p>}
      {main && !centered && <Coverage person={person} />}
      {(card.status || (person && !person.isActive)) && (
        <p className="mt-2 flex flex-wrap gap-1.5">
          {/* Własne tło, bo odcień chipa jest taki sam jak tło karty. */}
          {card.status && (
            <Badge tone={CARD_TONES[card.status]?.badge} className="border border-current !bg-surface">
              {statusLabel(card.status)}
            </Badge>
          )}
          {person && !person.isActive && <Badge tone="danger">Konto nieaktywne</Badge>}
        </p>
      )}
      {/* pay to null, dopóki nie zaznaczono „Pokaż pensje i umowy”. */}
      {pay && main && <Pay pay={pay[card.person.userID]} />}
      {showTopics && main && person.topics.length > 0 && <Topics topics={person.topics} />}
    </>
  );
};

const CardForm = ({ initial, people, groupOptions, busy, onSave, onCancel }) => {
  const [form, setForm] = useState({
    groupID: initial.groupID ?? "",
    userID: initial.userID ?? "",
    title: initial.title ?? "",
    note: initial.note ?? "",
    status: initial.status ?? "",
  });
  const id = `karta-${initial.id ?? `nowa-${initial.groupID ?? "top"}`}`;
  const bind = (name) => ({
    id: `${id}-${name}`,
    value: form[name],
    onChange: (e) => setForm({ ...form, [name]: e.target.value }),
  });
  const submit = async (e) => {
    e.preventDefault();
    if (await onSave(form)) onCancel();
  };

  return (
    <form onSubmit={submit} className="grid gap-3 p-3 rounded border border-accent-strong bg-surface text-left">
      <Field label="Osoba" htmlFor={`${id}-userID`}>
        <Select {...bind("userID")}>
          <option value="">Wakat</option>
          {/* Osoba z wygasłym kontem zostaje na liście tylko przy własnej karcie. */}
          <UserOptions users={people.map((p) => (p.id === initial.userID ? { ...p, isActive: 1 } : p))} />
        </Select>
      </Field>
      <Field label="Rola" htmlFor={`${id}-title`}>
        <Input {...bind("title")} maxLength={CARD_TITLE_MAX} required={!form.userID} />
      </Field>
      <Field label="Uwaga" htmlFor={`${id}-note`}>
        <Input {...bind("note")} maxLength={CARD_NOTE_MAX} />
      </Field>
      <Field label="Oznaczenie" htmlFor={`${id}-status`}>
        <Select {...bind("status")}>
          {CARD_STATUSES.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Miejsce" htmlFor={`${id}-groupID`}>
        <Select {...bind("groupID")}>
          <option value="">Szczyt schematu</option>
          {groupOptions.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </Select>
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy}>
          Zapisz
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          Anuluj
        </Button>
      </div>
    </form>
  );
};

const NameForm = ({ label, initial = "", busy, onSave, onCancel }) => {
  const [name, setName] = useState(initial);
  const submit = async (e) => {
    e.preventDefault();
    if (await onSave(name)) onCancel();
  };
  return (
    <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
      <Input
        aria-label={label}
        placeholder={label}
        value={name}
        onChange={(e) => setName(e.target.value)}
        maxLength={GROUP_NAME_MAX}
        required
        autoFocus
        className="!w-56 max-w-full"
      />
      <Button type="submit" size="sm" disabled={busy}>
        Zapisz
      </Button>
      <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
        Anuluj
      </Button>
    </form>
  );
};

/** Przycisk, który po kliknięciu zamienia się w formularz. */
const Adder = ({ label, children }) => {
  const [open, setOpen] = useState(false);
  if (open) return children(() => setOpen(false));
  return (
    <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
      + {label}
    </Button>
  );
};

const Tools = ({ name, first, last, busy, onMove, onEdit, onDelete }) => (
  <span className="flex gap-1">
    <IconButton label={`Przesuń wcześniej: ${name}`} disabled={busy || first} onClick={() => onMove("up")}>
      <ArrowUpIcon />
    </IconButton>
    <IconButton label={`Przesuń dalej: ${name}`} disabled={busy || last} onClick={() => onMove("down")}>
      <ArrowDownIcon />
    </IconButton>
    <IconButton label={`Edytuj: ${name}`} disabled={busy} onClick={onEdit}>
      <PencilIcon />
    </IconButton>
    <IconButton label={`Usuń: ${name}`} disabled={busy} onClick={onDelete}>
      <TrashIcon />
    </IconButton>
  </span>
);

const Card = ({ card, first, last, centered, ctx }) => {
  const [form, setForm] = useState(false);
  const { editing, busy, change } = ctx;
  const name = card.person?.name ?? "Wakat";
  const box = classNames(
    "block h-full px-3 py-2.5 border rounded shadow-plate",
    CARD_TONES[card.status]?.box ?? CARD_TONES[""].box,
    centered && "text-center"
  );

  if (editing && form) {
    return (
      <CardForm
        initial={card}
        people={ctx.people}
        groupOptions={ctx.groupOptions}
        busy={busy}
        onSave={(fields) => change(`karty/${card.id}`, "PATCH", fields)}
        onCancel={() => setForm(false)}
      />
    );
  }
  if (editing) {
    return (
      <div className={box}>
        <CardBody card={card} showTopics={ctx.showTopics} centered={centered} pay={ctx.pay} />
        <div className={classNames("mt-2 flex", centered && "justify-center")}>
          <Tools
            name={name}
            first={first}
            last={last}
            busy={busy}
            onMove={(move) => change(`karty/${card.id}`, "PATCH", { move })}
            onEdit={() => setForm(true)}
            onDelete={() =>
              window.confirm(`Usunąć kartę „${name}” ze schematu? Opis osoby zostanie zachowany.`) &&
              change(`karty/${card.id}`, "DELETE")
            }
          />
        </div>
      </div>
    );
  }
  if (!card.person) {
    return (
      <div className={box}>
        <CardBody card={card} />
      </div>
    );
  }
  return (
    <Link href={`/odpowiedzialnosci/${card.person.userID}`}>
      <a className={classNames(box, "transition-colors hover:border-accent-strong")}>
        <CardBody card={card} showTopics={ctx.showTopics} centered={centered} pay={ctx.pay} />
      </a>
    </Link>
  );
};

const CardGrid = ({ cards, wide, ctx }) => (
  <div
    className={classNames(
      "grid gap-2.5",
      wide && cards.length === 2 && "sm:grid-cols-2",
      wide && cards.length > 2 && "sm:grid-cols-2 xl:grid-cols-3"
    )}
  >
    {cards.map((card, i) => (
      <Card key={card.id} card={card} first={i === 0} last={i === cards.length - 1} ctx={ctx} />
    ))}
  </div>
);

const AddCard = ({ groupID, ctx }) => (
  <Adder label="Dodaj kartę">
    {(close) => (
      <CardForm
        initial={{ groupID }}
        people={ctx.people}
        groupOptions={ctx.groupOptions}
        busy={ctx.busy}
        onSave={(fields) => ctx.change("karty", "POST", fields)}
        onCancel={close}
      />
    )}
  </Adder>
);

// Nazwa grupy z narzędziami; w trakcie poprawiania — samo pole.
const GroupTitle = ({ group, first, last, ctx, children }) => {
  const [form, setForm] = useState(false);
  const { busy, change } = ctx;
  if (ctx.editing && form) {
    return (
      <NameForm
        label="Nazwa grupy"
        initial={group.name}
        busy={busy}
        onSave={(name) => change(`grupy/${group.id}`, "PATCH", { name })}
        onCancel={() => setForm(false)}
      />
    );
  }
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      {children}
      {ctx.editing && (
        <Tools
          name={group.name}
          first={first}
          last={last}
          busy={busy}
          onMove={(move) => change(`grupy/${group.id}`, "PATCH", { move })}
          onEdit={() => setForm(true)}
          onDelete={() => window.confirm(`Usunąć grupę „${group.name}”?`) && change(`grupy/${group.id}`, "DELETE")}
        />
      )}
    </div>
  );
};

// Osoby liczymy raz, choćby miały dwie karty; wakat to nie osoba.
const headcount = (column) => {
  const cards = [...column.cards, ...column.groups.flatMap((g) => g.cards)];
  const people = new Set(cards.filter((c) => c.person).map((c) => c.userID)).size;
  const vacancies = cards.filter((c) => !c.person).length;
  return [
    `${people} ${plural(people, "osoba", "osoby", "osób")}`,
    vacancies > 0 && `${vacancies} ${plural(vacancies, "wakat", "wakaty", "wakatów")}`,
  ]
    .filter(Boolean)
    .join(" + ");
};

const Column = ({ column, index, count, hasTop, ctx }) => (
  <section className={classNames("relative min-w-0", hasTop && "lg:pt-6")}>
    {/* Łączniki tylko tam, gdzie kolumny stoją obok siebie. Pozioma belka sięga
        w połowę odstępu (gap-5), żeby zeszła się z sąsiednią. */}
    {hasTop && (
      <span aria-hidden="true" className="hidden lg:block">
        <span className="absolute top-0 left-1/2 h-6 w-px bg-line-strong" />
        {count > 1 && (
          <span
            className={classNames(
              "absolute top-0 h-px bg-line-strong",
              index === 0 ? "left-1/2" : "-left-2.5",
              index === count - 1 ? "right-1/2" : "-right-2.5"
            )}
          />
        )}
      </span>
    )}
    <div className="p-3.5 border border-line rounded bg-raised/40">
      <div className="pb-2.5 mb-3 border-b border-line">
        <GroupTitle group={column} first={index === 0} last={index === count - 1} ctx={ctx}>
          <h2 className="text-xs font-bold uppercase tracking-signage">{column.name}</h2>
          <span className="font-mono text-xs text-muted">{headcount(column)}</span>
        </GroupTitle>
      </div>

      <div className="space-y-4">
        {column.cards.length > 0 && <CardGrid cards={column.cards} wide={column.groups.length > 0} ctx={ctx} />}
        {column.groups.map((group, i) => (
          <div key={group.id} className="space-y-2">
            <GroupTitle group={group} first={i === 0} last={i === column.groups.length - 1} ctx={ctx}>
              <h3 className="pl-2 border-l-2 border-line-strong text-xs uppercase tracking-signage text-muted">
                {group.name}
              </h3>
            </GroupTitle>
            <CardGrid cards={group.cards} wide ctx={ctx} />
            {ctx.editing && <AddCard groupID={group.id} ctx={ctx} />}
          </div>
        ))}
        {ctx.editing && (
          <div className="pt-2 border-t border-line flex flex-wrap gap-2">
            <AddCard groupID={column.id} ctx={ctx} />
            <Adder label="Dodaj podgrupę">
              {(close) => (
                <NameForm
                  label="Nazwa podgrupy"
                  busy={ctx.busy}
                  onSave={(name) => ctx.change("grupy", "POST", { name, parentID: column.id })}
                  onCancel={close}
                />
              )}
            </Adder>
          </div>
        )}
      </div>
    </div>
  </section>
);

/**
 * @param {object} props
 * @param {object} props.chart    wynik getChart() (services/orgChart.js)
 * @param {object[]} props.people konta do wyboru w formularzu karty
 * @param {boolean} props.editing tryb zmiany układu
 * @param {boolean} props.showTopics tematy i zastępcy na każdej karcie
 * @param {object|null} props.pay skrót pensji i umów wg userID; null = ukryte
 * @param {(path: string, method: string, payload?: object) => Promise<boolean>} props.change
 */
export default function OrgChart({ chart, people, editing, showTopics, pay, busy, change }) {
  const { top, columns, unplaced } = chart;
  const groupOptions = columns.flatMap((c) => [
    { id: c.id, label: c.name },
    ...c.groups.map((g) => ({ id: g.id, label: `${c.name} — ${g.name}` })),
  ]);
  const ctx = { people, groupOptions, editing, showTopics, pay, busy, change };

  return (
    <>
      <div className="flex flex-col items-center">
        {top.map((card, i) => (
          <div key={card.id} className="w-full max-w-xs">
            {i > 0 && <span aria-hidden="true" className="block mx-auto h-5 w-px bg-line-strong" />}
            <Card card={card} first={i === 0} last={i === top.length - 1} centered ctx={ctx} />
          </div>
        ))}
        {editing && (
          <div className="mt-2 w-full max-w-xs text-center">
            <AddCard groupID={null} ctx={ctx} />
          </div>
        )}
        {top.length > 0 && columns.length > 0 && (
          <span aria-hidden="true" className="block h-5 lg:h-6 w-px bg-line-strong" />
        )}
      </div>

      {/* Kolumna z podgrupami dostaje podwójną szerokość: mieści karty obok siebie. */}
      <div
        className="grid gap-5 items-start lg:grid-cols-[var(--kolumny)]"
        style={{ "--kolumny": columns.map((c) => `minmax(0, ${c.groups.length > 0 ? 2 : 1}fr)`).join(" ") }}
      >
        {columns.map((column, i) => (
          <Column
            key={column.id}
            column={column}
            index={i}
            count={columns.length}
            hasTop={top.length > 0}
            ctx={ctx}
          />
        ))}
      </div>

      {editing && (
        <div className="mt-4">
          <Adder label="Dodaj kolumnę">
            {(close) => (
              <NameForm
                label="Nazwa kolumny"
                busy={busy}
                onSave={(name) => change("grupy", "POST", { name })}
                onCancel={close}
              />
            )}
          </Adder>
        </div>
      )}

      {unplaced.length > 0 && (
        <section className="mt-8">
          <h2 className="text-xs font-bold uppercase tracking-signage">Poza schematem</h2>
          <p className="mt-1 mb-3 text-sm text-muted">
            Czynne konta bez karty. Miejsce nadasz przez „Zmień układ”, a potem „Dodaj kartę”.
          </p>
          <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {unplaced.map((person) => (
              <Card key={person.userID} card={{ person, status: "" }} ctx={{ ...ctx, editing: false }} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
