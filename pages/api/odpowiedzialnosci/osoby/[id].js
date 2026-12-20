import { findPerson, getPersonSheet, parseProfile, requireEditor, saveProfile } from "../../../../services/responsibilities";

// Opis roli i udostępnienie go pracownikowi.
//
//  PATCH { summary?, published? } → świeży arkusz osoby

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["PATCH"]);
  if (!by) return;

  const person = findPerson(req.query.id);
  if (!person) return res.status(404).json({ error: "not_found", message: "Nie ma takiego pracownika." });

  const input = parseProfile(req.body);
  if (input.error) return res.status(400).json({ error: "bad_profile", message: input.error });

  saveProfile(person.id, input, by);
  return res.status(200).json(getPersonSheet(person.id));
};
