"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import SelectedTags from "./SelectedTags";

export type TagOption = {
  value: string;
  label: string;
  // Results under the other filters. Options with 0 are left out of the list
  // unless they are selected, so that they can still be removed.
  count?: number;
  // Value of the broader option this one belongs to. It is listed right after
  // that option, indented.
  parent?: string;
};

type Props = {
  options: TagOption[];
  selected: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  emptyHint?: string;
  // Start with the option list open.
  defaultOpen?: boolean;
};

export default function TagMultiSelect({
  options,
  selected,
  onChange,
  placeholder = "Select…",
  emptyHint,
  defaultOpen = false,
}: Props) {
  const [open, setOpen] = useState(defaultOpen);
  const [query, setQuery] = useState("");
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    function onClickOutside(e: MouseEvent) {
      if (!ref.current) return;
      if (!ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, []);

  const labelByValue = useMemo(() => {
    const m = new Map<string, string>();
    for (const o of options) m.set(o.value, o.label);
    return m;
  }, [options]);

  // Options matching the typed text, before those without results are left out.
  const matching = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    const matches = (o: TagOption) => o.label.toLowerCase().includes(q);
    const hits = new Set(options.filter(matches).map((o) => o.value));
    // A hit brings its parent along for context, and its children to narrow to.
    const parentsOfHits = new Set(
      options.filter(matches).map((o) => o.parent),
    );
    return options.filter(
      (o) =>
        hits.has(o.value) ||
        parentsOfHits.has(o.value) ||
        (o.parent !== undefined && hits.has(o.parent)),
    );
  }, [options, query]);

  const filtered = useMemo(() => {
    const isUseful = (o: TagOption) =>
      o.count !== 0 || selected.includes(o.value);
    // A category stays above any subtype that is listed.
    const parents = new Set(matching.filter(isUseful).map((o) => o.parent));
    return matching.filter((o) => isUseful(o) || parents.has(o.value));
  }, [matching, selected]);
  const hiddenCount = matching.length - filtered.length;

  function toggle(value: string) {
    if (selected.includes(value)) {
      onChange(selected.filter((v) => v !== value));
    } else {
      // Selected values are alternatives, so a parent next to its child would
      // make the child pointless: the later choice replaces the earlier one.
      const parentOf = new Map(options.map((o) => [o.value, o.parent]));
      const kept = selected.filter(
        (v) => v !== parentOf.get(value) && parentOf.get(v) !== value,
      );
      onChange([...kept, value]);
    }
  }

  return (
    <div className="relative" ref={ref}>
      <div
        onClick={() => setOpen((v) => !v)}
        className={
          "min-h-[34px] px-2 py-1 text-sm border border-border rounded bg-card cursor-pointer flex flex-wrap gap-1 items-center " +
          // An open, empty box is covered by the dropdown's own filter input.
          (open && selected.length === 0 ? "invisible" : "")
        }
      >
        {selected.length === 0 ? (
          <span className="flex flex-1 items-center justify-between text-muted-foreground">
            {placeholder}
            <span aria-hidden="true" className="text-[10px]">
              ▼
            </span>
          </span>
        ) : (
          <SelectedTags
            selected={selected}
            labelOf={(v) => labelByValue.get(v) ?? v}
            onRemove={(v) => onChange(selected.filter((x) => x !== v))}
          />
        )}
      </div>

      {open && (
        <div
          className={
            "absolute z-30 w-full max-h-72 overflow-auto bg-popover border border-border rounded shadow-lg " +
            (selected.length === 0 ? "top-0" : "top-full mt-1")
          }
        >
          <div className="p-2 sticky top-0 bg-popover border-b border-border">
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Type to filter…"
              className="w-full px-2 py-1 text-sm border border-border rounded bg-card"
              autoFocus
            />
            {selected.length > 0 && (
              <button
                type="button"
                onClick={() => onChange([])}
                className="mt-1 text-xs text-muted-foreground hover:text-destructive"
              >
                Clear all ({selected.length})
              </button>
            )}
          </div>
          {matching.length === 0 ? (
            <div className="p-2 text-xs text-muted-foreground">
              {emptyHint ?? "No matches"}
            </div>
          ) : (
            <ul>
              {filtered.map((o) => {
                const isSelected = selected.includes(o.value);
                return (
                  <li key={o.value}>
                    <label
                      className={
                        "flex items-center gap-2 py-1 pr-2 text-sm " +
                        "hover:bg-muted cursor-pointer " +
                        (o.parent !== undefined ? "pl-7" : "pl-2")
                      }
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggle(o.value)}
                      />
                      <span className="truncate flex-1">{o.label}</span>
                      {o.count !== undefined && (
                        <span className="text-xs text-muted-foreground tabular-nums">
                          {o.count}
                        </span>
                      )}
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          {hiddenCount > 0 && (
            <div className="p-2 text-xs text-muted-foreground">
              {hiddenCount} more with no results under the current filters
            </div>
          )}
        </div>
      )}
    </div>
  );
}
