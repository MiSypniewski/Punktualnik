import { findPerson } from "../../../../services/responsibilities";
import {
  createSalaryChange,
  getPayByUser,
  getPaySheet,
  parseSalaryChange,
  requireSalaryAccess,
} from "../../../../services/salaries";

// Pensje zespołu. Dostęp: canSeeSalaries.
//
//  GET  → skrót na karty schematu, userID → {current, lastRaise, contract}
//  POST { userID, month, kind, net, gross, raiseNet, note } → świeży arkusz osoby

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireSalaryAccess(req, res, ["GET", "POST"]);
  if (!by) return;

  if (req.method === "GET") return res.status(200).json(getPayByUser());

  const person = findPerson(req.body?.userID);
  if (!person) return res.status(404).json({ error: "not_found", message: "Nie ma takiego pracownika." });

  const input = parseSalaryChange(req.body, person.id);
  if (input.error) return res.status(400).json({ error: "bad_salary", message: input.error });

  createSalaryChange(person.id, input, by);
  return res.status(201).json(getPaySheet(person.id));
};
