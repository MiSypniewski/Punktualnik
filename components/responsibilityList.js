import EmptyState from "./ui/emptyState";

/**
 * Zakres odpowiedzialności do czytania — na profilu pracownika.
 * @param {{summary: string, topics: {id: number, title: string, description: string, substituteName: string|null}[]}|null} sheet
 *        null = kierownik jeszcze nie udostępnił opisu
 */
export default function ResponsibilityList({ sheet }) {
  if (!sheet || (!sheet.summary && sheet.topics.length === 0)) {
    return (
      <EmptyState
        className="border border-line rounded bg-surface"
        title="Brak opisu"
        description="Twój zakres odpowiedzialności nie został jeszcze udostępniony. W razie pytań zwróć się do kierownika."
      />
    );
  }

  return (
    <div className="border border-line rounded bg-surface shadow-plate">
      {sheet.summary && <p className="px-4 py-3 text-sm leading-relaxed whitespace-pre-line">{sheet.summary}</p>}
      {sheet.topics.length > 0 && (
        <ol className={sheet.summary ? "border-t border-line divide-y divide-line-subtle" : "divide-y divide-line-subtle"}>
          {sheet.topics.map((topic) => (
            <li key={topic.id} className="px-4 py-3">
              <h3 className="font-semibold leading-snug">{topic.title}</h3>
              {topic.description && (
                <p className="mt-1 text-sm text-muted leading-relaxed whitespace-pre-line">{topic.description}</p>
              )}
              <p className="mt-1.5 text-sm">
                <span className="text-muted">Zastępstwo: </span>
                {topic.substituteName || <span className="text-muted">nie ustalono</span>}
              </p>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
