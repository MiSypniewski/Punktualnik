import { createCard, getChart, parseCard } from "../../../../services/orgChart";
import { requireEditor } from "../../../../services/responsibilities";

// Nowa karta na schemacie: osoba albo wakat (userID puste).
//
//  POST { groupID, userID, title, note, status } → świeży schemat

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["POST"]);
  if (!by) return;

  const input = parseCard(req.body);
  if (input.error) return res.status(400).json({ error: "bad_card", message: input.error });

  createCard(input);
  return res.status(201).json(getChart());
};
