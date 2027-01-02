"use client";

import {
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname } from "next/navigation";
import SearchBox, {
  type Suggestion,
} from "@/app/components/epigraphy/SearchBox";
import FilterChips from "@/app/components/epigraphy/FilterChips";
import ResultSnippets from "@/app/components/epigraphy/ResultSnippets";
import ResultsList from "@/app/components/epigraphy/ResultsList";
import ResizableSplit from "@/app/components/epigraphy/ResizableSplit";
import type { Section } from "@/app/components/epigraphy/EpigraphyInfoPanel";
import type { MapFocus } from "@/app/components/epigraphy/EpigraphyMapView";
import type { SearchFilters } from "@/app/lib/epigraphy/queries";
import type { InscriptionResult } from "@/app/lib/epigraphy/types";
import {
  explainMatch,
  facetCounts as computeFacetCounts,
  searchRows,
  type FacetVocab,
  type IndexRow,
} from "@/app/lib/epigraphy/local-search";
import {
  inscriptionIdFromPath,
  inscriptionPath,
} from "@/app/lib/epigraphy/resource-links";
import { loadLocalIndex } from "@/app/lib/epigraphy/local-index";
import { EDITOR_SIGN_IN_URL, useEditorUrl } from "@/app/lib/editor";
import { RAG_ENABLED } from "@/app/lib/featureFlags";
import { rowsToCsv, downloadCsv } from "@/app/lib/epigraphy/csv";

const EpigraphyMapView = dynamic(
  () => import("@/app/components/epigraphy/EpigraphyMapView"),
  { ssr: false },
);
const EpigraphyInfoPanel = dynamic(
  () => import("@/app/components/epigraphy/EpigraphyInfoPanel"),
  { ssr: false },
);

const PAGE_SIZE = 50;

type Tab = "list" | "map" | "table";
const TABS: [Tab, string][] = [
  ["list", "List"],
  ["map", "Map"],
  ["table", "Table"],
];

// Slider bounds = observed dating range across the static index (BC negative).
const TIME_MIN = -300;
const TIME_MAX = 1050;
const TIME_DEFAULT = 100;

function rowToResult(r: IndexRow): InscriptionResult {
  return {
    inscriptionUri: r.id,
    edcsId: r.id,
    placeLabel: r.place,
    provinceLabel: r.province,
    lat: r.lat,
    lon: r.lon,
    datingFrom: r.datingFrom != null ? String(r.datingFrom) : undefined,
    datingTo: r.datingTo != null ? String(r.datingTo) : undefined,
    text: r.text,
    publication: r.publication,
    persons: r.persons.join(" | ") || undefined,
    careers: r.careers.join(" | ") || undefined,
    benefactions: r.benefactions.join(" | ") || undefined,
    relationships: r.relationships.join(" | ") || undefined,
    communities: r.communities.join(" | ") || undefined,
    assessment: r.assessment,
  };
}

export default function EpigraphyApp() {
  // Inscription to open with. Read from the address rather than passed by the
  // page: we rewrite the address as the selection changes, so after Back it can
  // differ from the page that Next.js restores.
  const pathname = usePathname();
  const [initialId] = useState(() => inscriptionIdFromPath(pathname));
  const editorUrl = useEditorUrl();
  const [allRows, setAllRows] = useState<IndexRow[]>([]);
  const [vocab, setVocab] = useState<FacetVocab | null>(null);
  const [indexLoading, setIndexLoading] = useState(true);
  const [indexErr, setIndexErr] = useState<string | null>(null);

  // Text in the search box. Only becomes part of `committedFilters` on submit;
  // the filter chips commit immediately.
  const [query, setQuery] = useState(initialId ?? "");
  const [committedFilters, setCommittedFilters] =
    useState<SearchFilters | null>(
      initialId ? { keyword: initialId } : null,
    );
  // The landing page shows only the search box. "Browse map" leaves it without
  // running a search, so this is separate from `committedFilters`.
  const [started, setStarted] = useState(initialId !== null);
  const [tab, setTab] = useState<Tab>("list");
  // Mount the map on first visit to its tab, then keep it mounted so its
  // position and drawn region survive tab switches.
  const [mapMounted, setMapMounted] = useState(false);
  // Set by "View on map"; only applies while that inscription stays selected.
  const [mapFocus, setMapFocus] = useState<
    (MapFocus & { id: string | null }) | null
  >(null);
  const [showInfo, setShowInfo] = useState(initialId !== null);
  const [section, setSection] = useState<Section>("card");
  // EDCS-IDs inside the drawn region, or null when no region is active. We
  // store IDs (not rows) so the set stays valid as `matched` changes.
  const [regionIds, setRegionIds] = useState<Set<string> | null>(null);
  const [page, setPage] = useState(0);
  const [selected, setSelected] = useState<string | null>(initialId);
  // Time slider: when enabled, keep only inscriptions whose dating range
  // contains `timeYear`. Drives the map, table, and info panel together.
  const [timeYear, setTimeYear] = useState(TIME_DEFAULT);
  const [timeEnabled, setTimeEnabled] = useState(false);

  // Keep the address bar on the selected inscription, so it can be shared.
  useEffect(() => {
    const { pathname } = window.location;
    const path = selected
      ? inscriptionPath(selected)
      : pathname.startsWith("/inscription/")
        ? "/"
        : pathname;
    if (path !== pathname) {
      window.history.replaceState(null, "", path);
      document.title = selected ? `${selected} — EpigrAtlas` : "EpigrAtlas — 碑文検索";
    }
  }, [selected]);

  // Load local index once at startup.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { inscriptions, facets } = await loadLocalIndex();
        if (cancelled) return;
        setAllRows(inscriptions);
        setVocab(facets);
      } catch (e) {
        if (!cancelled) setIndexErr(e instanceof Error ? e.message : String(e));
      } finally {
        if (!cancelled) setIndexLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Counting takes a few hundred ms, so let the results render first.
  const countedFilters = useDeferredValue(committedFilters);
  const liveFacetCounts = useMemo(() => {
    if (allRows.length === 0) return null;
    return computeFacetCounts(allRows, countedFilters ?? {});
  }, [allRows, countedFilters]);

  // Committed search result set.
  const matched = useMemo<IndexRow[]>(() => {
    if (!committedFilters || allRows.length === 0) return [];
    return searchRows(allRows, committedFilters);
  }, [allRows, committedFilters]);

  // Time-filtered set: when the slider is on, keep only inscriptions whose
  // dating range contains the selected year. Inscriptions lacking dating are
  // excluded (matching the existing date-range filter behavior). Applied at the
  // IndexRow stage so comparisons stay numeric, then flows to map/table/info.
  const timeFiltered = useMemo<IndexRow[]>(() => {
    if (!timeEnabled) return matched;
    return matched.filter(
      (r) =>
        r.datingFrom !== undefined &&
        r.datingTo !== undefined &&
        r.datingFrom <= timeYear &&
        r.datingTo >= timeYear,
    );
  }, [matched, timeEnabled, timeYear]);

  // Effective rows = time-filtered set narrowed to the drawn region (if any).
  // Drives the table, info panel, and statistics simultaneously.
  const effectiveRows = useMemo<IndexRow[]>(() => {
    if (!regionIds) return timeFiltered;
    return timeFiltered.filter((r) => regionIds.has(r.id));
  }, [timeFiltered, regionIds]);

  const effectiveResults = useMemo(
    () => effectiveRows.map(rowToResult),
    [effectiveRows],
  );

  const visibleResults = useMemo(
    () => effectiveResults.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
    [effectiveResults, page],
  );

  // For the rows on screen: which person meets the filters, and how.
  const visibleMatches = useMemo(
    () =>
      new Map(
        effectiveRows
          .slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE)
          .map((r) => [r.id, explainMatch(r, committedFilters ?? {})]),
      ),
    [effectiveRows, page, committedFilters],
  );

  // Map plots the time-filtered result set, so the user can draw a region
  // across everything currently shown; region selection then narrows
  // `effectiveRows`. The time slider already constrained this set above.
  const mappableResults = useMemo(
    () =>
      timeFiltered
        .map(rowToResult)
        .filter((r) => r.lat != null && r.lon != null),
    [timeFiltered],
  );

  function handleSearch(f: SearchFilters) {
    setCommittedFilters(f);
    setRegionIds(null);
    setPage(0);
    setSelected(null);
    setStarted(true);
  }

  function submitQuery() {
    handleSearch({ ...committedFilters, keyword: query.trim() || undefined });
  }

  // A suggestion replaces the half-typed text with a facet filter.
  function pickSuggestion(s: Suggestion) {
    const current = committedFilters?.[s.facet] ?? [];
    setQuery("");
    handleSearch({
      ...committedFilters,
      keyword: undefined,
      [s.facet]: current.includes(s.value) ? current : [...current, s.value],
    });
  }

  function goHome() {
    setQuery("");
    setCommittedFilters(null);
    setRegionIds(null);
    setPage(0);
    setSelected(null);
    setTimeEnabled(false);
    setTab("list");
    setMapMounted(false);
    setMapFocus(null);
    setShowInfo(false);
    setStarted(false);
  }

  function openTab(next: Tab) {
    setTab(next);
    if (next === "map") setMapMounted(true);
  }

  // Picking a result shows that inscription, even if the panel was on Stats/AI.
  const handleSelect = useCallback((id: string) => {
    setSelected(id);
    setSection((s) => (s === "refs" ? s : "card"));
    setShowInfo(true);
  }, []);

  // Stats and AI cover the whole result set; the other sections need a selected
  // inscription, so the panel closes when that drops out of the results.
  const onResultSet = section === "stats" || section === "rag";
  const infoOpen =
    committedFilters !== null &&
    showInfo &&
    (onResultSet || effectiveRows.some((r) => r.id === selected));

  const handleRegionFilter = useCallback(
    (rows: InscriptionResult[] | null) => {
      setRegionIds(rows ? new Set(rows.map((r) => r.edcsId)) : null);
      setPage(0);
      setSelected(null);
    },
    [],
  );

  function changePage(nextPage: number) {
    if (nextPage < 0) return;
    if (nextPage * PAGE_SIZE >= effectiveResults.length) return;
    setPage(nextPage);
  }

  const totalCount = committedFilters ? effectiveResults.length : null;

  // The map also works without a search ("Browse map"), so users can browse
  // reference overlays (Pleiades places, roads/rivers) and use place search.
  // Before a search `mappableResults` is empty, so no inscription markers draw.
  const mapPane = (
    <div className="relative isolate h-full w-full">
      <EpigraphyMapView
        results={mappableResults}
        onSelect={handleSelect}
        onRegionFilter={handleRegionFilter}
        focus={selected && mapFocus?.id === selected ? mapFocus : null}
      />
    </div>
  );

  const emptyMessage =
    totalCount === null
      ? indexLoading
        ? "Loading index…"
        : "Enter a search or pick a filter to see inscriptions"
      : regionIds
        ? "No inscriptions in the selected region"
        : "No matching inscriptions found";

  const resultsPane = (
    <section className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-sm text-muted-foreground md:pl-8">
        {totalCount !== null && (
          <span>{totalCount.toLocaleString("en-US")} results</span>
        )}
        {regionIds && (
          <ConstraintTag
            label="Map region"
            onClear={() => handleRegionFilter(null)}
          />
        )}
        {effectiveResults.length > 0 && (
          <button
            onClick={() =>
              downloadCsv(
                `epigraphy-search-${effectiveResults.length}.csv`,
                rowsToCsv(effectiveResults),
              )
            }
            className="ml-auto text-primary hover:underline"
          >
            Download CSV
          </button>
        )}
      </div>
      {visibleResults.length === 0 ? (
        <p className="px-4 py-2 text-sm md:pl-8">{emptyMessage}</p>
      ) : tab === "table" ? (
        <>
          <div key={page} className="min-h-0 flex-1">
            <ResultsList
              results={visibleResults}
              selectedEdcsId={selected}
              onSelect={handleSelect}
            />
          </div>
          <Pagination
            page={page}
            pageCount={Math.ceil(effectiveResults.length / PAGE_SIZE)}
            onChange={setPage}
          />
        </>
      ) : (
        // Keyed by page so a new page starts scrolled to the top.
        <div
          key={page}
          className="min-h-0 flex-1 overflow-y-auto px-1 pb-6 md:pl-5"
        >
          <ResultSnippets
            results={visibleResults}
            selectedEdcsId={selected}
            onSelect={handleSelect}
            keyword={committedFilters?.keyword}
            matches={visibleMatches}
          />
          <Pagination
            page={page}
            pageCount={Math.ceil(effectiveResults.length / PAGE_SIZE)}
            onChange={setPage}
          />
        </div>
      )}
    </section>
  );

  const infoPane = (
    <aside className="h-full min-h-0 overflow-hidden">
      {committedFilters ? (
        <EpigraphyInfoPanel
          rows={effectiveRows}
          selectedEdcsId={selected}
          onClose={() => {
            setSelected(null);
            setShowInfo(false);
          }}
          section={section}
          onSectionChange={setSection}
          onSelectInscription={setSelected}
          onShowOnMap={(lat, lon) => {
            setMapFocus({ id: selected, lat, lon });
            openTab("map");
          }}
        />
      ) : null}
    </aside>
  );

  const sparqlLink = (
    <>
      <Link
        href="/sparql"
        className="whitespace-nowrap text-sm text-foreground hover:underline"
      >
        SPARQL エンドポイント
      </Link>
      <Link
        href="/developers"
        className="whitespace-nowrap text-sm text-foreground hover:underline"
      >
        API
      </Link>
    </>
  );

  const searchBox = (
    <SearchBox
      value={query}
      onChange={setQuery}
      onSubmit={submitQuery}
      onPick={pickSuggestion}
      vocab={vocab}
      autoFocus={!started}
    />
  );

  const errorBanner = indexErr && (
    <div className="p-3 text-xs text-destructive bg-destructive/10">
      Failed to load index: {indexErr}
    </div>
  );

  if (!started) {
    const homeButton =
      "rounded bg-muted px-4 py-2 text-sm hover:shadow-sm hover:ring-1 hover:ring-border";
    return (
      <div className="flex h-screen flex-col bg-card text-foreground">
        <header className="flex flex-wrap items-center justify-end gap-x-5 gap-y-2 px-6 py-4">
          {sparqlLink}
          {editorUrl ? (
            <span className="whitespace-nowrap text-sm text-muted-foreground">
              Signed in as an editor
            </span>
          ) : (
            <a
              href={EDITOR_SIGN_IN_URL}
              className="whitespace-nowrap rounded border border-primary px-4 py-2 text-sm font-medium text-primary hover:bg-primary/10"
            >
              Editor sign-in
            </a>
          )}
        </header>
        {errorBanner}
        <main className="flex flex-1 flex-col items-center px-4 pt-[14vh]">
          <h1 className="mb-8 font-display text-6xl text-primary md:text-7xl">
            EpigrAtlas
          </h1>
          <div className="w-full max-w-[584px]">{searchBox}</div>
          <div className="mt-7 flex gap-3">
            <button onClick={submitQuery} className={homeButton}>
              Search inscriptions
            </button>
            <button
              onClick={() => {
                openTab("map");
                setStarted(true);
              }}
              className={homeButton}
            >
              Browse map
            </button>
          </div>
          <p className="mt-8 text-sm text-muted-foreground">
            {allRows.length > 0
              ? `${allRows.length.toLocaleString("en-US")} inscriptions, searchable by text, place and person`
              : indexLoading
                ? "Loading index…"
                : ""}
          </p>
        </main>
      </div>
    );
  }

  return (
    <div className="flex h-screen flex-col bg-card text-foreground">
      <header className="relative z-20 shrink-0 border-b border-border px-4 pt-4 md:px-8">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3">
          <button
            onClick={goHome}
            aria-label="EpigrAtlas home"
            className="whitespace-nowrap font-display text-3xl text-primary"
          >
            EpigrAtlas
          </button>
          <div className="min-w-[260px] max-w-[692px] flex-1">{searchBox}</div>
          <div className="ml-auto flex gap-4">{sparqlLink}</div>
        </div>
        <nav className="mt-3 flex items-center gap-6 text-sm" aria-label="View">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              onClick={() => openTab(key)}
              aria-current={tab === key ? "page" : undefined}
              className={
                "border-b-[3px] pb-2 " +
                (tab === key
                  ? "border-primary text-primary"
                  : "border-transparent text-muted-foreground hover:text-foreground")
              }
            >
              {label}
            </button>
          ))}
          {committedFilters && (
            <button
              onClick={() => {
                if (infoOpen && onResultSet) {
                  setShowInfo(false);
                } else {
                  setSection("stats");
                  setShowInfo(true);
                }
              }}
              aria-pressed={infoOpen && onResultSet}
              className={
                "ml-auto pb-2 " +
                (infoOpen && onResultSet
                  ? "text-primary"
                  : "text-muted-foreground hover:text-foreground")
              }
            >
              {RAG_ENABLED ? "Stats & AI" : "Stats"}
            </button>
          )}
        </nav>
      </header>
      <div className="relative z-10 shrink-0 border-b border-border px-4 py-2 md:px-8">
        <FilterChips
          filters={committedFilters ?? {}}
          onChange={handleSearch}
          vocab={vocab}
          loading={indexLoading}
          facetCounts={liveFacetCounts}
          time={{
            min: TIME_MIN,
            max: TIME_MAX,
            year: timeYear,
            enabled: timeEnabled,
            onYearChange: (y) => {
              setTimeYear(y);
              setPage(0);
            },
            onEnabledChange: (on) => {
              setTimeEnabled(on);
              setPage(0);
            },
          }}
        />
      </div>
      {errorBanner}

      <main className="min-h-0 flex-1">
        <ResizableSplit
          direction="horizontal"
          only={infoOpen ? null : "first"}
          initialFirstPct={54}
          minFirstPct={25}
          maxFirstPct={80}
          first={
            <div className="relative h-full">
              <div className={tab === "map" ? "hidden" : "h-full"}>
                {resultsPane}
              </div>
              {/* `invisible` rather than `hidden`: Leaflet layers fail to draw
                  in a zero-sized container if results change meanwhile. */}
              {mapMounted && (
                <div
                  className={
                    "absolute inset-0 " + (tab === "map" ? "" : "invisible")
                  }
                >
                  {mapPane}
                </div>
              )}
            </div>
          }
          second={infoPane}
        />
      </main>
    </div>
  );
}

function ConstraintTag({
  label,
  onClear,
}: {
  label: string;
  onClear: () => void;
}) {
  return (
    <span className="flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs text-primary">
      {label}
      <button onClick={onClear} aria-label={`Clear ${label}`}>
        ×
      </button>
    </span>
  );
}

function Pagination({
  page,
  pageCount,
  onChange,
}: {
  page: number;
  pageCount: number;
  onChange: (page: number) => void;
}) {
  if (pageCount <= 1) return null;
  // A window of up to 10 page numbers around the current page.
  const start = Math.max(0, Math.min(page - 5, pageCount - 10));
  const pages = Array.from(
    { length: Math.min(10, pageCount) },
    (_, i) => start + i,
  );
  return (
    <nav
      aria-label="Result pages"
      className="flex shrink-0 flex-wrap items-center gap-1 px-3 py-3 text-sm text-primary"
    >
      {page > 0 && (
        <button
          onClick={() => onChange(page - 1)}
          className="px-2 hover:underline"
        >
          Previous
        </button>
      )}
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          aria-label={`Page ${p + 1}`}
          aria-current={p === page ? "page" : undefined}
          className={
            "min-w-8 px-1 py-1 " +
            (p === page ? "font-semibold text-foreground" : "hover:underline")
          }
        >
          {p + 1}
        </button>
      ))}
      {page < pageCount - 1 && (
        <button
          onClick={() => onChange(page + 1)}
          className="px-2 hover:underline"
        >
          Next
        </button>
      )}
    </nav>
  );
}
