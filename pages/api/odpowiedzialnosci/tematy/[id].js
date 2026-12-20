import {
  deleteTopic,
  getPersonSheet,
  getTopic,
  moveTopic,
  parseTopic,
  requireEditor,
  updateTopic,
} from "../../../../services/responsibilities";

// Jeden temat. Każda odpowiedź to świeży arkusz właściciela tematu.
//
//  PATCH  { title, description, substituteID } — poprawka
//  PATCH  { move: "up" | "down" }              — zmiana kolejności
//  DELETE                                      — usunięcie

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["PATCH", "DELETE"]);
  if (!by) return;

  const topic = getTopic(req.query.id);
  if (!topic) return res.status(404).json({ error: "not_found", message: "Nie ma takiego tematu." });

  if (req.method === "DELETE") {
    deleteTopic(topic.id);
  } else if (req.body?.move === "up" || req.body?.move === "down") {
    moveTopic(topic, req.body.move);
  } else {
    const input = parseTopic(req.body, topic.userID, topic);
    if (input.error) return res.status(400).json({ error: "bad_topic", message: input.error });
    updateTopic(topic.id, input, by);
  }
  return res.status(200).json(getPersonSheet(topic.userID));
};
