import { deleteGroup, getChart, getGroup, moveGroup, parseGroupName, renameGroup } from "../../../../services/orgChart";
import { requireEditor } from "../../../../services/responsibilities";

// Jedna kolumna albo podgrupa. Każda odpowiedź to świeży schemat.
//
//  PATCH  { name } | { move: "up" | "down" }
//  DELETE — tylko pusta

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["PATCH", "DELETE"]);
  if (!by) return;

  const group = getGroup(req.query.id);
  if (!group) return res.status(404).json({ error: "not_found", message: "Nie ma takiej grupy." });

  if (req.method === "DELETE") {
    if (!deleteGroup(group)) {
      return res.status(409).json({ error: "not_empty", message: "Najpierw przenieś albo usuń karty i podgrupy." });
    }
  } else if (req.body?.move === "up" || req.body?.move === "down") {
    moveGroup(group, req.body.move);
  } else {
    const input = parseGroupName(req.body);
    if (input.error) return res.status(400).json({ error: "bad_group", message: input.error });
    renameGroup(group.id, input.name);
  }
  return res.status(200).json(getChart());
};
