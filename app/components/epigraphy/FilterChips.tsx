"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SearchFilters } from "@/app/lib/epigraphy/queries";
import {
  combinesActorFilters,
  type FacetVocab,
} from "@/app/lib/epigraphy/local-search";
import { objectTypeTree } from "@/app/lib/epigraphy/object-hierarchy";
import TagMultiSelect, { type TagOption } from "./TagMultiSelect";
import TimeSlider, { formatYear, type TimeSliderProps } from "./TimeSlider";
import NameAutocompleteInput from "./NameAutocompleteInput";

type Props = {
  filters: SearchFilters;
  // Filters apply immediately; there is no separate submit step.
  onChange: (f: SearchFilters) => void;
  vocab: FacetVocab | null;
  // Whether `vocab` is still on its way; null afterwards means it failed.
  loading: boolean;
  // Per-facet { value -> count } for the current filters, used to leave
  // out 0-result options and show counts in the dropdowns.
  facetCounts: Record<string, Map<string, number>> | null;
  // Single-year filter, shown under "Date" next to the from/to range.
  time: TimeSliderProps;
};

// Filter keys holding a list of selected values.
type ListKey = {
  [K in keyof SearchFilters]-?: NonNullable<SearchFilters[K]> extends string[]
    ? K
    : never;
}[keyof SearchFilters];

// What a position is limited to; shown when the index has values for it. The
// short name is the one search results use ("consul [iteration: 2]").
const ATTRIBUTE_FIELDS = [
  ["City or community", "community", "positionCommunities", "positionCommunity"],
  ["Province or region", "region", "positionRegions", "positionRegion"],
  ["Military unit", "unit", "positionUnits", "positionUnit"],
  ["Cult served (deity or deified emperor)", "cult", "positionCults", "positionCult"],
  ["Iteration (2 = held for the second time)", "iteration", "positionIterations", "positionIteration"],
  ["Status (e.g. designated)", "status", "positionStatuses", "positionStatus"],
  ["Responsibility", "duty", "positionDuties", "positionDuty"],
  ["Other detail", "other", "positionOthers", "positionOther"],
] as const satisfies [label: string, short: string, key: ListKey, facet: keyof FacetVocab][];

function Chip({
  label,
  selected,
  children,
}: {
  label: string;
  // Display strings for the active values under this chip.
  selected: string[];
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e: MouseEvent) {
      // Not contains(e.target): picking a suggestion removes it from the DOM
      // before this runs, which would make it look like an outside click.
      if (ref.current && !e.composedPath().includes(ref.current)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onClickOutside);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const active = selected.length > 0;
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={
          "flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm " +
          (active
            ? "border-primary/40 bg-primary/10 text-primary"
            : "border-border text-muted-foreground hover:bg-muted")
        }
      >
        <span className="max-w-[300px] truncate">
          {active ? `${label}: ${selected[0]}` : label}
        </span>
        {selected.length > 1 && <span>+{selected.length - 1}</span>}
        <span aria-hidden="true" className="text-[10px]">
          ▼
        </span>
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 flex w-80 flex-col gap-3 rounded-lg border border-border bg-popover p-3 text-sm shadow-lg">
          {children}
        </div>
      )}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}

export default function FilterChips({
  filters,
  onChange,
  vocab,
  loading,
  facetCounts,
  time,
}: Props) {
  const displayName = useMemo(() => {
    const m = new Map<string, string>();
    for (const v of vocab?.nomen ?? []) m.set(`nomen:${v.key}`, v.display);
    for (const v of vocab?.cognomen ?? []) m.set(`cognomen:${v.key}`, v.display);
    return m;
  }, [vocab]);

  // Without the index, an empty list does not mean "no matches".
  const emptyHint = vocab
    ? undefined
    : loading
      ? "Loading…"
      : "Options could not be loaded";

  const objectTypes = useMemo(
    () => objectTypeTree(vocab?.objectType ?? []),
    [vocab],
  );

  // Findspots within the selected provinces (all of them when none is set).
  const placesIn = (provinces: string[] | undefined): string[] => [
    ...new Set(
      (vocab?.place ?? [])
        .filter(
          (p) =>
            !provinces?.length ||
            (p.province !== undefined && provinces.includes(p.province)),
        )
        .map((p) => p.label),
    ),
  ];

  function setList(key: ListKey, values: string[]) {
    const next: SearchFilters = {
      ...filters,
      [key]: values.length > 0 ? values : undefined,
    };
    // Drop findspots that no longer fall inside the selected provinces.
    if (key === "provinceUris" && values.length > 0 && next.placeUris) {
      const valid = new Set(placesIn(values));
      const kept = next.placeUris.filter((p) => valid.has(p));
      next.placeUris = kept.length > 0 ? kept : undefined;
    }
    onChange(next);
  }

  function setYear(key: "datingFrom" | "datingTo", raw: string) {
    onChange({ ...filters, [key]: raw === "" ? undefined : Number(raw) });
  }

  function select(
    label: string,
    key: ListKey,
    facet: string,
    values: string[] | undefined,
    // For chips with a single list: skip the extra click to open it.
    defaultOpen = false,
    // Value -> the broader value it is listed under.
    parents?: Map<string, string | undefined>,
  ) {
    const selected = filters[key] ?? [];
    const counts = facetCounts?.[facet];
    const options: TagOption[] = (values ?? []).map((v) => {
      const parent = parents?.get(v);
      return { value: v, label: v, parent, count: counts && (counts.get(v) ?? 0) };
    });
    return (
      <Field label={label}>
        <TagMultiSelect
          options={options}
          selected={selected}
          onChange={(v) => setList(key, v)}
          defaultOpen={defaultOpen}
          emptyHint={emptyHint}
        />
      </Field>
    );
  }

  function nameInput(key: "nomen" | "cognomen", example: string) {
    return (
      <Field label={key}>
        <NameAutocompleteInput
          vocab={vocab?.[key] ?? []}
          selected={filters[key] ?? []}
          onChange={(v) => setList(key, v)}
          counts={facetCounts?.[key]}
          emptyHint={emptyHint}
          placeholder={`Type to select… (e.g. ${example})`}
        />
      </Field>
    );
  }

  const picked = (...keys: ListKey[]): string[] =>
    keys.flatMap((k) =>
      (filters[k] ?? []).map((v) => displayName.get(`${k}:${v}`) ?? v),
    );

  // Only the details found with the chosen position: a consul has iterations but
  // no cult. Selected values stay, so that they can be removed.
  const hasAttributes = ATTRIBUTE_FIELDS.some(([, , , facet]) => vocab?.[facet]?.length);
  const attributeFields = ATTRIBUTE_FIELDS.flatMap(([label, short, key, facet]) => {
    const counts = facetCounts?.[facet];
    const values = [
      ...new Set([
        ...(filters[key] ?? []),
        ...(vocab?.[facet] ?? []).filter((v) => !counts || counts.get(v)),
      ]),
    ];
    if (facet === "positionIteration") values.sort((a, b) => Number(a) - Number(b));
    return values.length > 0 ? [[label, short, key, facet, values] as const] : [];
  });

  // "consul [iteration: 2]", as in the search results.
  const positions = picked("positionNormalizeds", "positionCanonicals", "positionAbstracts");
  const limits = ATTRIBUTE_FIELDS.flatMap(([, short, key]) =>
    filters[key]?.length ? [`${short}: ${filters[key].join(" / ")}`] : [],
  ).join("; ");
  const positionSummary = limits
    ? [`${positions.join(" / ")} [${limits}]`.trim()]
    : positions;

  const { datingFrom, datingTo } = filters;
  const dateSummary: string[] = [];
  if (time.enabled) dateSummary.push(formatYear(time.year));
  if (datingFrom !== undefined || datingTo !== undefined) {
    dateSummary.push(`${datingFrom ?? "…"} – ${datingTo ?? "…"}`);
  }

  const anyActive =
    dateSummary.length > 0 ||
    Object.entries(filters).some(([, v]) => Array.isArray(v) && v.length > 0);

  const yearCls =
    "w-full rounded border border-border bg-card px-2 py-1.5 text-sm";

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Chip label="Province" selected={picked("provinceUris")}>
        {select("Province", "provinceUris", "province", vocab?.province, true)}
      </Chip>
      <Chip label="Findspot" selected={picked("placeUris")}>
        {select(
          "Findspot",
          "placeUris",
          "place",
          placesIn(filters.provinceUris),
          true,
        )}
      </Chip>
      <Chip label="Date" selected={dateSummary}>
        <div className="grid grid-cols-2 gap-2">
          <Field label="From (BC negative)">
            <input
              type="number"
              aria-label="Date from"
              value={datingFrom ?? ""}
              onChange={(e) => setYear("datingFrom", e.target.value)}
              placeholder="-50"
              className={yearCls}
            />
          </Field>
          <Field label="To">
            <input
              type="number"
              aria-label="Date to"
              value={datingTo ?? ""}
              onChange={(e) => setYear("datingTo", e.target.value)}
              placeholder="200"
              className={yearCls}
            />
          </Field>
        </div>
        <div className="border-t border-border pt-3">
          <TimeSlider {...time} />
        </div>
      </Chip>
      <Chip
        label="Person"
        selected={picked(
          "nomen",
          "cognomen",
          "socialStatuses",
        )}
      >
        {nameInput("nomen", "Iulius")}
        {nameInput("cognomen", "Caesar")}
        {select(
          "Social status",
          "socialStatuses",
          "socialStatus",
          vocab?.socialStatus,
        )}
      </Chip>
      <Chip label="Position" selected={positionSummary}>
        {select(
          "Position (normalized)",
          "positionNormalizeds",
          "positionNormalized",
          vocab?.positionNormalized,
        )}
        {hasAttributes && (
          <div className="ml-1 flex flex-col gap-3 border-l-2 border-primary/30 pl-3">
            <p className="text-xs text-muted-foreground">
              {attributeFields.length > 0
                ? "… limited to (same position). Not recorded for every position yet."
                : "No further details are recorded for this position."}
            </p>
            {attributeFields.map(([label, , key, facet, values]) => (
              <div key={key}>{select(label, key, facet, values)}</div>
            ))}
          </div>
        )}
        <div className="flex flex-col gap-3 border-t border-border pt-3">
          {select(
            "Position (spelling variants combined)",
            "positionCanonicals",
            "positionCanonical",
            vocab?.positionCanonical,
          )}
          {select(
            "Position (abstract)",
            "positionAbstracts",
            "positionAbstract",
            vocab?.positionAbstract,
          )}
        </div>
      </Chip>
      <Chip
        label="Benefaction"
        selected={picked("benefactionTypes", "objectTypes")}
      >
        {select(
          "Benefaction type",
          "benefactionTypes",
          "benefactionType",
          vocab?.benefactionType,
        )}
        {select(
          "Object type",
          "objectTypes",
          "objectType",
          objectTypes.map((o) => o.value),
          false,
          new Map(objectTypes.map((o) => [o.value, o.parent])),
        )}
      </Chip>
      <Chip
        label="Relationship & community"
        selected={[
          ...picked("relationshipTypes"),
          ...picked("relationshipRoles").map((r) => `is ${r}`),
          ...picked("relationshipCounterparts").map((r) => `has ${r}`),
          ...picked("communityTypes"),
        ]}
      >
        {select(
          "Relationship type",
          "relationshipTypes",
          "relationshipType",
          vocab?.relationshipType,
        )}
        {select(
          "Person is … (e.g. somebody's son, patron)",
          "relationshipRoles",
          "relationshipRole",
          vocab?.relationshipRole,
        )}
        {select(
          "Person has … (e.g. a son, a patron)",
          "relationshipCounterparts",
          "relationshipCounterpart",
          vocab?.relationshipRole,
        )}
        {select(
          "Community type",
          "communityTypes",
          "communityType",
          vocab?.communityType,
        )}
      </Chip>
      <Chip label="Deity" selected={picked("divinityTypes")}>
        {select("Deity", "divinityTypes", "divinityType", vocab?.divinityType, true)}
      </Chip>
      {combinesActorFilters(filters) && (
        <label
          className="flex cursor-pointer items-center gap-1.5 px-1 text-sm"
          title="On: one person or group must meet every Person, Benefaction and Relationship condition. Off: the inscription only has to mention each of them."
        >
          <input
            type="checkbox"
            checked={!filters.mentionedAnywhere}
            onChange={(e) =>
              onChange({
                ...filters,
                mentionedAnywhere: e.target.checked ? undefined : true,
              })
            }
            className="accent-primary"
          />
          Same person
        </label>
      )}
      {anyActive && (
        <button
          type="button"
          onClick={() => {
            time.onEnabledChange(false);
            onChange({ keyword: filters.keyword });
          }}
          className="px-2 py-1 text-sm text-primary hover:underline"
        >
          Clear filters
        </button>
      )}
    </div>
  );
}
