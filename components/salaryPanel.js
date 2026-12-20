import { useState } from "react";
import Alert from "./ui/alert";
import Badge from "./ui/badge";
import Button from "./ui/button";
import Field, { Input, Select } from "./ui/field";
import Plate, { PlateHeader } from "./ui/plate";
import { Num, Table, TableWrap, Td, Th, Tr } from "./ui/table";
import { sendChange } from "../utils/responsibilities";
import {
  CHANGE_KINDS,
  CONTRACT_TYPES,
  SALARY_NOTE_MAX,
  contractLabel,
  contractTerm,
  kindLabel,
  money,
  monthLabel,
} from "../utils/salaries";

const FormButtons = ({ busy, label, onCancel }) => (
  <div className="flex gap-2">
    <Button type="submit" size="sm" disabled={busy}>
      {label}
    </Button>
    <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
      Anuluj
    </Button>
  </div>
);

const ChangeForm = ({ initial = {}, busy, submitLabel, onSave, onCancel }) => {
  const [form, setForm] = useState({
    month: initial.month ?? "",
    kind: initial.kind ?? "podwyzka",
    net: initial.net ?? "",
    gross: initial.gross ?? "",
    raiseNet: initial.raiseNet ?? "",
    note: initial.note ?? "",
  });
  const id = `pensja-${initial.id ?? "nowa"}`;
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
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Od miesiąca" htmlFor={`${id}-month`}>
          <Input type="month" placeholder="RRRR-MM" {...bind("month")} required autoFocus />
        </Field>
        <Field label="Rodzaj wpisu" htmlFor={`${id}-kind`}>
          <Select {...bind("kind")}>
            {CHANGE_KINDS.map((k) => (
              <option key={k.value} value={k.value}>
                {k.label}
              </option>
            ))}
          </Select>
        </Field>
        {form.kind === "podwyzka" && (
          <Field label="Kwota podwyżki netto" htmlFor={`${id}-raiseNet`}>
            <Input inputMode="numeric" {...bind("raiseNet")} />
          </Field>
        )}
        <Field label="Pensja brutto" htmlFor={`${id}-gross`}>
          <Input inputMode="numeric" {...bind("gross")} />
        </Field>
        <Field label="Pensja netto" htmlFor={`${id}-net`}>
          <Input inputMode="numeric" {...bind("net")} />
        </Field>
        <Field label="Uwaga" htmlFor={`${id}-note`}>
          <Input {...bind("note")} maxLength={SALARY_NOTE_MAX} />
        </Field>
      </div>
      <p className="text-xs text-muted">Kwoty miesięczne, w pełnych złotych. Wystarczy brutto albo netto.</p>
      <FormButtons busy={busy} label={submitLabel} onCancel={onCancel} />
    </form>
  );
};

const ContractForm = ({ initial, busy, onSave, onCancel }) => {
  const [type, setType] = useState(initial.type);
  const [term, setTerm] = useState(initial.indefinite ? "stale" : initial.endDate ? "data" : "");
  const [endDate, setEndDate] = useState(initial.endDate ?? "");
  const submit = async (e) => {
    e.preventDefault();
    const saved = await onSave({ type, indefinite: term === "stale", endDate: term === "data" ? endDate : "" });
    if (saved) onCancel();
  };
  return (
    <form onSubmit={submit} className="grid gap-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Rodzaj umowy" htmlFor="umowa-rodzaj">
          <Select id="umowa-rodzaj" value={type} onChange={(e) => setType(e.target.value)} autoFocus>
            {CONTRACT_TYPES.map((t) => (
              <option key={t.value} value={t.value}>
                {t.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Czas trwania" htmlFor="umowa-okres">
          <Select id="umowa-okres" value={term} onChange={(e) => setTerm(e.target.value)}>
            <option value="">Nie uzupełniono</option>
            <option value="data">Do określonego dnia</option>
            <option value="stale">Na czas nieokreślony</option>
          </Select>
        </Field>
        {term === "data" && (
          <Field label="Umowa do" htmlFor="umowa-koniec">
            <Input id="umowa-koniec" type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required />
          </Field>
        )}
      </div>
      <FormButtons busy={busy} label="Zapisz" onCancel={onCancel} />
    </form>
  );
};

const Fact = ({ label, children }) => (
  <div>
    <dt className="text-xs font-semibold uppercase tracking-signage text-muted">{label}</dt>
    <dd className="mt-1">{children}</dd>
  </div>
);

const Big = ({ children }) => <span className="block font-mono text-lg font-semibold">{children}</span>;
const Small = ({ children }) => <span className="block text-sm text-muted">{children}</span>;

const growthLabel = ({ base, percent }) =>
  `${percent > 0 ? "+" : ""}${percent.toFixed(1).replace(".", ",")}% ${base === "net" ? "netto" : "brutto"}`;

const orDash = (n) => (n ? money(n) : <span className="text-muted">—</span>);

/**
 * Umowa i pełna historia pensji jednej osoby. Renderowane wyłącznie dla kont
 * z canSeeSalaries; `initialPay` to wynik getPaySheet() (services/salaries.js).
 */
export default function SalaryPanel({ person, initialPay }) {
  const [pay, setPay] = useState(initialPay);
  // Otwarty formularz: "contract", "new" albo id wpisu. Jeden naraz.
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const close = () => setOpen(null);

  const change = async (...args) => {
    setBusy(true);
    setErr("");
    try {
      setPay(await sendChange(...args));
      return true;
    } catch (e) {
      setErr(e.message);
      return false;
    } finally {
      setBusy(false);
    }
  };

  const { current, lastRaise, contract, history } = pay;

  return (
    <div className="mb-6 space-y-6">
      <Alert>{err}</Alert>

      <Plate>
        <PlateHeader title="Wynagrodzenie i umowa" aside="widoczne tylko dla osób z dostępem do pensji" />
        <dl className="grid gap-4 p-4 sm:grid-cols-3">
          <Fact label="Obecna pensja">
            {current ? (
              <>
                <Big>{current.gross ? `${money(current.gross)} brutto` : `${money(current.net)} netto`}</Big>
                <Small>
                  {current.gross && current.net ? `${money(current.net)} netto, ` : ""}od {monthLabel(current.month)}
                </Small>
              </>
            ) : (
              <Small>brak danych</Small>
            )}
          </Fact>
          <Fact label="Ostatnia podwyżka">
            {lastRaise ? (
              <>
                <Big>{monthLabel(lastRaise.month)}</Big>
                {lastRaise.raiseNet && <Small>+{money(lastRaise.raiseNet)} netto</Small>}
              </>
            ) : (
              <Small>{current ? "jeszcze nie było" : "brak danych"}</Small>
            )}
          </Fact>
          <Fact label="Umowa">
            <span className="block font-semibold">{contractLabel(contract.type)}</span>
            <span className={contract.ended ? "block text-sm text-danger-strong" : "block text-sm text-muted"}>
              {contractTerm(contract)}
            </span>
            {open !== "contract" && (
              <Button variant="secondary" size="sm" className="mt-2" onClick={() => setOpen("contract")} disabled={busy}>
                Zmień umowę
              </Button>
            )}
          </Fact>
        </dl>
        {open === "contract" && (
          <div className="p-4 border-t border-line">
            <ContractForm
              initial={contract}
              busy={busy}
              onSave={(fields) => change(`umowy/${person.id}`, "PATCH", fields)}
              onCancel={close}
            />
          </div>
        )}
      </Plate>

      <Plate>
        <PlateHeader title="Historia podwyżek" aside={history.length > 0 && "od najnowszej"} />
        {history.length === 0 ? (
          <p className="p-4 text-sm text-muted">Brak wpisów. Dodaj pensję początkową albo obecną.</p>
        ) : (
          <TableWrap className="px-4">
            <Table>
              <thead>
                <tr>
                  <Th>Od</Th>
                  <Th>Wpis</Th>
                  <Th align="right">Podwyżka netto</Th>
                  <Th align="right">Brutto</Th>
                  <Th align="right">Netto</Th>
                  <Th align="right">Zmiana pensji</Th>
                  {/* Bez .sr-only: pozycja absolutna wychodzi z TableWrap i rozpycha stronę na telefonie. */}
                  <Th aria-label="Działania" />
                </tr>
              </thead>
              <tbody>
                {history.map((h) =>
                  open === h.id ? (
                    <Tr key={h.id}>
                      <Td colSpan={7} className="py-4">
                        <ChangeForm
                          initial={h}
                          busy={busy}
                          submitLabel="Zapisz zmiany"
                          onSave={(fields) => change(`pensje/${h.id}`, "PATCH", fields)}
                          onCancel={close}
                        />
                      </Td>
                    </Tr>
                  ) : (
                    <Tr key={h.id}>
                      <Td className="font-mono whitespace-nowrap">{monthLabel(h.month)}</Td>
                      <Td>
                        {kindLabel(h.kind)}
                        {h.upcoming && <Badge className="ml-2">Zaplanowana</Badge>}
                        {h.note && <span className="block text-xs text-muted">{h.note}</span>}
                      </Td>
                      <Num>{h.raiseNet ? `+${money(h.raiseNet)}` : orDash(null)}</Num>
                      <Num>{orDash(h.gross)}</Num>
                      <Num>{orDash(h.net)}</Num>
                      <Num>{h.growth ? growthLabel(h.growth) : orDash(null)}</Num>
                      <Td className="whitespace-nowrap text-right">
                        <Button variant="ghost" size="sm" onClick={() => setOpen(h.id)} disabled={busy}>
                          Edytuj
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          disabled={busy}
                          onClick={() =>
                            window.confirm(`Usunąć wpis od ${monthLabel(h.month)}?`) &&
                            change(`pensje/${h.id}`, "DELETE")
                          }
                        >
                          Usuń
                        </Button>
                      </Td>
                    </Tr>
                  )
                )}
              </tbody>
            </Table>
          </TableWrap>
        )}
        <div className="p-4">
          {open === "new" ? (
            <ChangeForm
              busy={busy}
              submitLabel="Dodaj wpis"
              onSave={(fields) => change("pensje", "POST", { userID: person.id, ...fields })}
              onCancel={close}
            />
          ) : (
            <Button variant="secondary" size="sm" onClick={() => setOpen("new")} disabled={busy}>
              Dodaj wpis
            </Button>
          )}
        </div>
        {history.length > 0 && (
          <p className="px-4 pb-4 text-xs text-muted max-w-prose">
            „Zmiana pensji” to różnica względem poprzedniego wpisu. Bywa inna niż sama podwyżka, na przykład przez zmiany
            podatków.
          </p>
        )}
      </Plate>
    </div>
  );
}
