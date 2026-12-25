"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { FacetVocab } from "@/app/lib/epigraphy/local-search";
import { normalizeName } from "@/app/lib/epigraphy/name-normalize";

// A pick from the autocomplete list. Suggestions apply a facet filter rather
// than plain text, because names are inflected in the inscription text and a
// substring search on the nominative form would miss most of them.
export type Suggestion = {
  facet: "provinceUris" | "placeUris" | "nomen" | "cognomen";
  value: string;
  label: string;
  hint: string;
};

type Props = {
  value: string;
  onChange: (value: string) => void;
  onSubmit: () => void;
  onPick: (s: Suggestion) => void;
  vocab: FacetVocab | null;
  autoFocus?: boolean;
};

const PER_FACET = 3;

function suggest(vocab: FacetVocab | null, query: string): Suggestion[] {
  const q = query.trim().toLowerCase();
  if (!vocab || q.length < 2) return [];
  const nameQ = normalizeName(query);
  const labels = (
    facet: Suggestion["facet"],
    hint: string,
    values: string[],
  ): Suggestion[] =>
    values
      .filter((v) => v.toLowerCase().startsWith(q))
      .slice(0, PER_FACET)
      .map((v) => ({ facet, hint, value: v, label: v }));
  const names = (facet: "nomen" | "cognomen"): Suggestion[] =>
    nameQ
      ? vocab[facet]
          .filter((v) => v.key.startsWith(nameQ))
          .slice(0, PER_FACET)
          .map((v) => ({ facet, hint: facet, value: v.key, label: v.display }))
      : [];
  return [
    ...labels("provinceUris", "Province", vocab.province),
    ...labels(
      "placeUris",
      "Findspot",
      [...new Set(vocab.place.map((p) => p.label))],
    ),
    ...names("nomen"),
    ...names("cognomen"),
  ];
}

export function SearchIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      className={className}
      aria-hidden="true"
    >
      <circle cx="11" cy="11" r="7" />
      <path d="m20 20-4-4" />
    </svg>
  );
}

export default function SearchBox({
  value,
  onChange,
  onSubmit,
  onPick,
  vocab,
  autoFocus,
}: Props) {
  const [open, setOpen] = useState(false);
  // -1 = nothing highlighted, so Enter runs the typed text as a keyword search.
  const [highlight, setHighlight] = useState(-1);
  const ref = useRef<HTMLFormElement>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const suggestions = useMemo(() => suggest(vocab, value), [vocab, value]);
  const showList = open && suggestions.length > 0;

  function pick(s: Suggestion) {
    setOpen(false);
    setHighlight(-1);
    onPick(s);
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    // Enter that confirms an IME conversion must not run a search.
    if (e.nativeEvent.isComposing) return;
    if (e.key === "Escape") setOpen(false);
    if (!showList) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => (h + 1 >= suggestions.length ? -1 : h + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => (h < 0 ? suggestions.length - 1 : h - 1));
    } else if (e.key === "Enter" && suggestions[highlight]) {
      e.preventDefault();
      pick(suggestions[highlight]);
    }
  }

  return (
    <form
      ref={ref}
      role="search"
      className="relative w-full"
      onSubmit={(e) => {
        e.preventDefault();
        setOpen(false);
        onSubmit();
      }}
    >
      <div
        className={
          "flex h-12 items-center gap-2 border border-border bg-card pl-5 pr-2 transition-shadow hover:shadow-md focus-within:shadow-md " +
          (showList ? "rounded-t-3xl" : "rounded-full")
        }
      >
        <input
          type="text"
          value={value}
          autoFocus={autoFocus}
          onChange={(e) => {
            onChange(e.target.value);
            setHighlight(-1);
            setOpen(true);
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={onKeyDown}
          placeholder="Inscription text, place, name, EDCS-ID"
          aria-label="Search inscriptions"
          role="combobox"
          aria-expanded={showList}
          aria-controls="search-suggestions"
          aria-activedescendant={
            showList && highlight >= 0
              ? `search-suggestion-${highlight}`
              : undefined
          }
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-base outline-none"
        />
        {value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Clear search text"
            className="h-9 w-9 rounded-full text-xl text-muted-foreground hover:bg-muted"
          >
            ×
          </button>
        )}
        <button
          type="submit"
          aria-label="Search"
          className="flex h-9 w-9 items-center justify-center rounded-full text-primary hover:bg-muted"
        >
          <SearchIcon className="h-5 w-5" />
        </button>
      </div>
      {showList && (
        <ul
          id="search-suggestions"
          role="listbox"
          className="absolute inset-x-0 top-full z-40 overflow-hidden rounded-b-3xl border border-t-0 border-border bg-popover pb-3 pt-1 text-left shadow-md"
        >
          {suggestions.map((s, i) => (
            <li
              key={`${s.facet}-${s.value}`}
              id={`search-suggestion-${i}`}
              role="option"
              aria-selected={i === highlight}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s);
              }}
              onMouseEnter={() => setHighlight(i)}
              className={
                "flex cursor-pointer items-center gap-3 px-5 py-1.5 " +
                (i === highlight ? "bg-muted" : "")
              }
            >
              <SearchIcon className="h-4 w-4 shrink-0 text-muted-foreground" />
              <span className="min-w-0 flex-1 truncate">{s.label}</span>
              <span className="text-xs text-muted-foreground">{s.hint}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  );
}
