import { createTopic, findPerson, getPersonSheet, parseTopic, requireEditor } from "../../../../services/responsibilities";

// Nowy temat w zakresie osoby.
//
//  POST { userID, title, description, substituteID } → świeży arkusz osoby

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["POST"]);
  if (!by) return;

  const person = findPerson(req.body?.userID);
  if (!person) return res.status(404).json({ error: "not_found", message: "Nie ma takiego pracownika." });

  const input = parseTopic(req.body, person.id);
  if (input.error) return res.status(400).json({ error: "bad_topic", message: input.error });

  createTopic(person.id, input, by);
  return res.status(201).json(getPersonSheet(person.id));
};
