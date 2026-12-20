import {
  deleteSalaryChange,
  getPaySheet,
  getSalaryChange,
  parseSalaryChange,
  requireSalaryAccess,
  updateSalaryChange,
} from "../../../../services/salaries";

// Jeden wpis historii pensji. Odpowiedź to świeży arkusz osoby.
//
//  PATCH  { month, kind, net, gross, raiseNet, note }
//  DELETE

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireSalaryAccess(req, res, ["PATCH", "DELETE"]);
  if (!by) return;

  const change = getSalaryChange(req.query.id);
  if (!change) return res.status(404).json({ error: "not_found", message: "Nie ma takiego wpisu." });

  if (req.method === "DELETE") {
    deleteSalaryChange(change.id);
  } else {
    const input = parseSalaryChange(req.body, change.userID, change);
    if (input.error) return res.status(400).json({ error: "bad_salary", message: input.error });
    updateSalaryChange(change.id, input, by);
  }
  return res.status(200).json(getPaySheet(change.userID));
};
