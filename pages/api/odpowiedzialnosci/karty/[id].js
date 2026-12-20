import { deleteCard, getCard, getChart, moveCard, parseCard, updateCard } from "../../../../services/orgChart";
import { requireEditor } from "../../../../services/responsibilities";

// Jedna karta. Każda odpowiedź to świeży schemat. Usunięcie karty nie rusza
// opisu osoby — trafia ona z powrotem na listę „Poza schematem”.
//
//  PATCH  { groupID, userID, title, note, status } | { move: "up" | "down" }
//  DELETE

// eslint-disable-next-line import/no-anonymous-default-export
export default async (req, res) => {
  const by = await requireEditor(req, res, ["PATCH", "DELETE"]);
  if (!by) return;

  const card = getCard(req.query.id);
  if (!card) return res.status(404).json({ error: "not_found", message: "Nie ma takiej karty." });

  if (req.method === "DELETE") {
    deleteCard(card.id);
  } else if (req.body?.move === "up" || req.body?.move === "down") {
    moveCard(card, req.body.move);
  } else {
    const input = parseCard(req.body, card);
    if (input.error) return res.status(400).json({ error: "bad_card", message: input.error });
    updateCard(card.id, input);
  }
  return res.status(200).json(getChart());
};
