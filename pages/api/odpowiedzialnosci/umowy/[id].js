import { findPerson } from "../../../../services/responsibilities";
import { getPaySheet, parseContract, requireSalaryAccess, saveContract } from "../../../../services/salaries";

// Umowa osoby (id = konto). Dostęp: canSeeSalaries.
//
//  PATCH { type, indefinite, endDate } → świeży arkusz osoby

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireSalaryAccess(req, res, ["PATCH"]);
  if (!by) return;

  const person = findPerson(req.query.id);
  if (!person) return res.status(404).json({ error: "not_found", message: "Nie ma takiego pracownika." });

  const input = parseContract(req.body);
  if (input.error) return res.status(400).json({ error: "bad_contract", message: input.error });

  saveContract(person.id, input, by);
  return res.status(200).json(getPaySheet(person.id));
};
