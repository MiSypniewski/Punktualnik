import { createGroup, getChart, parseNewGroup } from "../../../../services/orgChart";
import { requireEditor } from "../../../../services/responsibilities";

// Nowa kolumna albo podgrupa schematu.
//
//  POST { name, parentID? } → świeży schemat

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["POST"]);
  if (!by) return;

  const input = parseNewGroup(req.body);
  if (input.error) return res.status(400).json({ error: "bad_group", message: input.error });

  createGroup(input);
  return res.status(201).json(getChart());
};
