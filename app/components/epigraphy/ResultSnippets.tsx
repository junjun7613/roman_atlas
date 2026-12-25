"use client";

import { AssessmentPills } from "./AssessmentBadge";
import type { ActorMatch } from "@/app/lib/epigraphy/local-search";
import type { InscriptionResult } from "@/app/lib/epigraphy/types";

type Props = {
  results: InscriptionResult[];
  selectedEdcsId: string | null;
  onSelect: (edcsId: string) => void;
  // Committed keyword, emphasised inside the inscription text.
  keyword?: string;
  // Who meets the person-related filters, by EDCS-ID.
  matches: Map<string, ActorMatch[]>;
};

const LEAD = 80;
const MAX_PERSONS = 3;

// Inscription text with the first keyword hit in bold. Long texts are cut to
// start shortly before the hit so it stays inside the clamped lines.
function Excerpt({ text, keyword }: { text: string; keyword?: string }) {
  const k = keyword?.trim().toLowerCase();
  const at = k ? text.toLowerCase().indexOf(k) : -1;
  if (!k || at < 0) return <>{text}</>;
  const start = at > LEAD * 2 ? at - LEAD : 0;
  return (
    <>
      {start > 0 && "… "}
      {text.slice(start, at)}
      <strong>{text.slice(at, at + k.length)}</strong>
      {text.slice(at + k.length)}
    </>
  );
}

export default function ResultSnippets({
  results,
  selectedEdcsId,
  onSelect,
  keyword,
  matches,
}: Props) {
  return (
    <ol className="flex max-w-[680px] flex-col gap-2">
      {results.map((r, i) => {
        const active = r.edcsId === selectedEdcsId;
        const matched = (matches.get(r.edcsId) ?? []).slice(0, MAX_PERSONS);
        // First reference only: concordances ("A = B = C") are often long
        // enough to push the findspot out of the title.
        const reference = r.publication?.split(/ \| | = /)[0];
        const persons = r.persons?.split(" | ").filter(Boolean) ?? [];
        const dating =
          r.datingFrom || r.datingTo
            ? `${r.datingFrom ?? "?"} – ${r.datingTo ?? "?"}`
            : null;
        return (
          <li
            key={`${r.edcsId}-${i}`}
            className={"rounded-lg px-3 py-2.5 " + (active ? "bg-accent" : "")}
          >
            <button
              type="button"
              onClick={() => onSelect(r.edcsId)}
              aria-current={active || undefined}
              className="group block w-full cursor-pointer text-left"
            >
              <span className="block truncate text-xs text-muted-foreground">
                {[r.edcsId, r.provinceLabel, r.placeLabel]
                  .filter(Boolean)
                  .join(" › ")}
              </span>
              <span className="block truncate text-xl leading-snug text-link group-hover:underline">
                {[reference || r.edcsId, r.placeLabel]
                  .filter(Boolean)
                  .join(" — ")}
              </span>
            </button>
            {r.assessment && (
              <div className="mt-1">
                <AssessmentPills status={r.assessment} />
              </div>
            )}
            <p className="mt-1 line-clamp-3 break-words text-sm leading-relaxed">
              {dating && (
                <span className="text-muted-foreground">{dating} — </span>
              )}
              {r.text ? (
                <Excerpt text={r.text} keyword={keyword} />
              ) : (
                <span className="text-muted-foreground">No text recorded</span>
              )}
            </p>
            {matched.map((m, j) => (
              <p key={j} className="mt-1 text-sm">
                <span className="font-medium">{m.name}</span>
                {m.facts.length > 0 && (
                  <span className="text-primary"> → {m.facts.join(" · ")}</span>
                )}
              </p>
            ))}
            {matched.length === 0 && persons.length > 0 && (
              <p className="mt-1 truncate text-xs text-muted-foreground">
                Persons (AI-extracted): {persons.slice(0, MAX_PERSONS).join(" · ")}
                {persons.length > MAX_PERSONS &&
                  ` +${persons.length - MAX_PERSONS}`}
              </p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
