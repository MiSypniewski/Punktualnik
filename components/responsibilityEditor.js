import { useState } from "react";
import Link from "next/link";
import Alert from "./ui/alert";
import Badge from "./ui/badge";
import Button, { IconButton } from "./ui/button";
import EmptyState from "./ui/emptyState";
import Field, { Checkbox, Input, Select, Textarea } from "./ui/field";
import Plate, { PlateHeader } from "./ui/plate";
import UserOptions from "./ui/userOptions";
import { ArrowDownIcon, ArrowUpIcon } from "./ui/icons";
import { SUMMARY_MAX, TOPIC_TEXT_MAX, TOPIC_TITLE_MAX, sendChange } from "../utils/responsibilities";

const TopicForm = ({ initial = {}, people, busy, submitLabel, onSave, onCancel }) => {
  const [form, setForm] = useState({
    title: initial.title ?? "",
    description: initial.description ?? "",
    substituteID: initial.substituteID ?? "",
  });
  const id = `temat-${initial.id ?? "nowy"}`;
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
    <form onSubmit={submit} className="grid gap-3">
      <Field label="Temat" htmlFor={`${id}-title`}>
        <Input {...bind("title")} maxLength={TOPIC_TITLE_MAX} required autoFocus />
      </Field>
      <Field label="Na czym polega" htmlFor={`${id}-description`}>
        <Textarea {...bind("description")} rows={4} maxLength={TOPIC_TEXT_MAX} />
      </Field>
      <Field label="Osoba zastępująca" htmlFor={`${id}-substituteID`}>
        <Select {...bind("substituteID")}>
          <option value="">Nie ustalono</option>
          <UserOptions users={people} />
        </Select>
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={busy || !form.title.trim()}>
          {submitLabel}
        </Button>
        <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
          Anuluj
        </Button>
      </div>
    </form>
  );
};

const SummaryForm = ({ initial, busy, onSave, onCancel }) => {
  const [summary, setSummary] = useState(initial);
  const submit = async (e) => {
    e.preventDefault();
    if (await onSave(summary)) onCancel();
  };
  return (
    <form onSubmit={submit} className="grid gap-3">
      <Field label="Rola w skrócie" htmlFor="opis-roli">
        <Textarea
          id="opis-roli"
          rows={3}
          maxLength={SUMMARY_MAX}
          value={summary}
          onChange={(e) => setSummary(e.target.value)}
          autoFocus
        />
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

const Substitute = ({ topic }) => {
  if (!topic.substituteID) return <span className="text-danger-strong">nie ustalono</span>;
  return (
    <>
      <Link
        href={`/odpowiedzialnosci/${topic.substituteID}`}
        className="font-medium text-accent-strong hover:underline"
      >
        {topic.substituteName}
      </Link>
      {!topic.substituteActive && (
        <Badge tone="danger" className="ml-2">
          Konto nieaktywne
        </Badge>
      )}
    </>
  );
};

/**
 * Zakres jednej osoby: skrót roli, tematy z zastępcami i udostępnienie.
 * Każda zmiana zapisuje się od razu, a odpowiedź API to cały świeży arkusz.
 */
export default function ResponsibilityEditor({ person, people, initialSheet }) {
  const [sheet, setSheet] = useState(initialSheet);
  // Otwarty formularz: "summary", "new" albo id tematu. Jeden naraz.
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const close = () => setOpen(null);

  const change = async (...args) => {
    setBusy(true);
    setErr("");
    try {
      setSheet(await sendChange(...args));
      return true;
    } catch (e) {
      setErr(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Zastępca, którego konto wygasło, zostaje na liście przy swoim temacie —
  // inaczej formularz po cichu pokazałby „nie ustalono”.
  const candidates = (currentID) =>
    people.filter((p) => p.id !== person.id).map((p) => (p.id === currentID ? { ...p, isActive: 1 } : p));

  const { topics, covers } = sheet;
  const missing = topics.filter((t) => !t.substituteID || !t.substituteActive).length;

  return (
    <div className="space-y-6">
      <Alert>{err}</Alert>

      <Plate>
        <PlateHeader title="Rola w skrócie" aside={sheet.published ? "udostępniony" : "szkic"} />
        <div className="p-4">
          {open === "summary" ? (
            <SummaryForm
              initial={sheet.summary}
              busy={busy}
              onSave={(summary) => change(`osoby/${person.id}`, "PATCH", { summary })}
              onCancel={close}
            />
          ) : (
            <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-3">
              <p className="text-sm leading-relaxed whitespace-pre-line max-w-prose">
                {sheet.summary || <span className="text-muted">Brak opisu roli.</span>}
              </p>
              <Button variant="secondary" size="sm" onClick={() => setOpen("summary")} disabled={busy}>
                Edytuj
              </Button>
            </div>
          )}
        </div>
        <div className="px-4 py-3 border-t border-line">
          <Checkbox
            label="Udostępnij ten opis pracownikowi"
            checked={sheet.published}
            disabled={busy}
            onChange={(e) => change(`osoby/${person.id}`, "PATCH", { published: e.target.checked })}
          />
          <p className="mt-1 text-xs text-muted">
            {sheet.published
              ? "Pracownik widzi opis na swoim profilu, a każda zmiana jest u niego widoczna od razu."
              : "To szkic. Pracownik widzi tylko informację, że opisu jeszcze nie udostępniono."}
          </p>
        </div>
      </Plate>

      <Plate>
        <PlateHeader
          title="Zakres odpowiedzialności"
          aside={topics.length > 0 && (missing > 0 ? `bez zastępcy: ${missing} z ${topics.length}` : "zastępstwa ustalone")}
        />
        {topics.length === 0 && open !== "new" && (
          <EmptyState title="Brak tematów" description="Dodaj pierwszy temat, za który odpowiada ta osoba." />
        )}
        <ol className="divide-y divide-line-subtle">
          {topics.map((topic, i) => (
            <li key={topic.id} className="p-4">
              {open === topic.id ? (
                <TopicForm
                  initial={topic}
                  people={candidates(topic.substituteID)}
                  busy={busy}
                  submitLabel="Zapisz zmiany"
                  onSave={(fields) => change(`tematy/${topic.id}`, "PATCH", fields)}
                  onCancel={close}
                />
              ) : (
                <div className="flex flex-wrap sm:flex-nowrap items-start justify-between gap-x-4 gap-y-2">
                  <div className="min-w-0">
                    <h3 className="font-semibold leading-snug">{topic.title}</h3>
                    {topic.description && (
                      <p className="mt-1 text-sm text-muted leading-relaxed whitespace-pre-line max-w-prose">
                        {topic.description}
                      </p>
                    )}
                    <p className="mt-1.5 text-sm">
                      <span className="text-muted">Zastępstwo: </span>
                      <Substitute topic={topic} />
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <IconButton
                      label={`Wyżej: ${topic.title}`}
                      disabled={busy || i === 0}
                      onClick={() => change(`tematy/${topic.id}`, "PATCH", { move: "up" })}
                    >
                      <ArrowUpIcon />
                    </IconButton>
                    <IconButton
                      label={`Niżej: ${topic.title}`}
                      disabled={busy || i === topics.length - 1}
                      onClick={() => change(`tematy/${topic.id}`, "PATCH", { move: "down" })}
                    >
                      <ArrowDownIcon />
                    </IconButton>
                    <Button variant="ghost" size="sm" onClick={() => setOpen(topic.id)} disabled={busy}>
                      Edytuj
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      disabled={busy}
                      onClick={() =>
                        window.confirm(`Usunąć temat „${topic.title}”?`) && change(`tematy/${topic.id}`, "DELETE")
                      }
                    >
                      Usuń
                    </Button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
        <div className="p-4 border-t border-line">
          {open === "new" ? (
            <TopicForm
              people={candidates(null)}
              busy={busy}
              submitLabel="Dodaj temat"
              onSave={(fields) => change("tematy", "POST", { userID: person.id, ...fields })}
              onCancel={close}
            />
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setOpen("new")} disabled={busy}>
              Dodaj temat
            </Button>
          )}
        </div>
      </Plate>

      <Plate>
        <PlateHeader title="Zastępuje innych" aside="lista niewidoczna dla pracownika" />
        {covers.length === 0 ? (
          <p className="p-4 text-sm text-muted">Ta osoba nie zastępuje nikogo w żadnym temacie.</p>
        ) : (
          <ul className="divide-y divide-line-subtle">
            {covers.map((c) => (
              <li key={c.id} className="px-4 py-2.5 text-sm">
                <Link
                  href={`/odpowiedzialnosci/${c.userID}`}
                  className="font-medium text-accent-strong hover:underline"
                >
                  {c.ownerName}
                </Link>
                <span className="text-muted"> — {c.title}</span>
              </li>
            ))}
          </ul>
        )}
      </Plate>

      {sheet.updatedAt && (
        <p className="text-xs text-muted">
          Rola i udostępnienie: ostatnia zmiana {sheet.updatedAt.slice(0, 16)}
          {sheet.updatedByName ? ` (${sheet.updatedByName})` : ""}
        </p>
      )}
    </div>
  );
}
