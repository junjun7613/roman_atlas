import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { FacetKindLocal, FacetsBundle, IndexRow, InscriptionsBundle } from "./local-search";
import { normalizeNameKeys } from "./name-normalize";
import { RESOURCE_BASE } from "./namespace";
import type { SearchFilters } from "./queries";

// The public search API, /api/inscriptions and /api/inscriptions/values: the
// site's own search (local-search.ts) over the same index, run on the server.
// Parameters and output are a promise to other people's programs, so they are
// spelled out here rather than following the index. Documented in /developers.

type Index = { generatedAt: string; rows: IndexRow[]; places: string[] };
let index: Promise<Index> | undefined;

// Kept in memory between requests. next.config.ts ships the files with the
// functions that call this.
export function loadIndex(): Promise<Index> {
  index ??= (async () => {
    const read = async (name: string) =>
      JSON.parse(await readFile(join(process.cwd(), "public/data/index", name), "utf8"));
    const facets: FacetsBundle = await read("facets.json");
    const chunks: InscriptionsBundle[] = await Promise.all(
      Array.from({ length: facets.chunkCount ?? 1 }, (_, i) => read(`inscriptions-${i}.json`)),
    );
    return {
      generatedAt: facets.generatedAt,
      rows: chunks.flatMap((c) => c.inscriptions),
      places: facets.facets.place.map((p) => p.label),
    };
  })().catch((e) => {
    index = undefined; // so the next request tries again
    throw e;
  });
  return index;
}

// Parameters that take values of a facet, repeatable: any of the values.
const FACETS = {
  province: { filter: "provinceUris", kind: "province" },
  place: { filter: "placeUris", kind: "place" },
  nomen: { filter: "nomen", kind: "nomen" },
  cognomen: { filter: "cognomen", kind: "cognomen" },
  status: { filter: "socialStatuses", kind: "socialStatus" },
  position: { filter: "positionCanonicals", kind: "positionCanonical" },
  position_abstract: { filter: "positionAbstracts", kind: "positionAbstract" },
  position_normalized: { filter: "positionNormalizeds", kind: "positionNormalized" },
  position_community: { filter: "positionCommunities", kind: "positionCommunity" },
  position_region: { filter: "positionRegions", kind: "positionRegion" },
  position_unit: { filter: "positionUnits", kind: "positionUnit" },
  position_cult: { filter: "positionCults", kind: "positionCult" },
  position_iteration: { filter: "positionIterations", kind: "positionIteration" },
  position_status: { filter: "positionStatuses", kind: "positionStatus" },
  position_duty: { filter: "positionDuties", kind: "positionDuty" },
  position_other: { filter: "positionOthers", kind: "positionOther" },
  benefaction: { filter: "benefactionTypes", kind: "benefactionType" },
  object: { filter: "objectTypes", kind: "objectType" },
  relationship: { filter: "relationshipTypes", kind: "relationshipType" },
  is: { filter: "relationshipRoles", kind: "relationshipRole" },
  has: { filter: "relationshipCounterparts", kind: "relationshipCounterpart" },
  community: { filter: "communityTypes", kind: "communityType" },
  deity: { filter: "divinityTypes", kind: "divinityType" },
} as const satisfies Record<string, { filter: keyof SearchFilters; kind: FacetKindLocal }>;
type FacetName = keyof typeof FACETS;
const FACET_NAMES = Object.keys(FACETS) as FacetName[];
const SINGLE = ["q", "from", "to", "scope", "limit", "offset"];

/** A mistake in the request; the message is for the caller. */
export class BadRequest extends Error {}

function integer(params: URLSearchParams, name: string, min: number, max: number) {
  const raw = params.get(name);
  if (raw === null) return undefined;
  const n = /^-?\d{1,9}$/.test(raw) ? Number(raw) : NaN;
  if (!(n >= min && n <= max)) {
    throw new BadRequest(`${name} must be a whole number from ${min} to ${max}`);
  }
  return n;
}

export function facetKind(name: string | null): FacetKindLocal {
  if (name && Object.hasOwn(FACETS, name)) return FACETS[name as FacetName].kind;
  throw new BadRequest(`field must be one of: ${FACET_NAMES.join(", ")}`);
}

export function parseSearch(
  params: URLSearchParams,
  { places, rows }: Index,
  { maxLimit, defaultLimit, extra = [] }: { maxLimit: number; defaultLimit: number; extra?: string[] },
): { filters: SearchFilters; limit: number; offset: number } {
  const single = [...SINGLE, ...extra];
  for (const name of new Set(params.keys())) {
    // A misspelt filter must not silently return everything.
    if (!single.includes(name) && !Object.hasOwn(FACETS, name)) {
      throw new BadRequest(`Unknown parameter "${name}". Use: ${[...single, ...FACET_NAMES].join(", ")}`);
    }
    if (single.includes(name) && params.getAll(name).length > 1) {
      throw new BadRequest(`${name} can be given only once`);
    }
  }
  const scope = params.get("scope") ?? "person";
  if (scope !== "person" && scope !== "inscription") {
    throw new BadRequest("scope must be person or inscription");
  }
  const filters: SearchFilters = {
    keyword: params.get("q") ?? undefined,
    datingFrom: integer(params, "from", -9999, 9999),
    datingTo: integer(params, "to", -9999, 9999),
    mentionedAnywhere: scope === "inscription",
  };
  if ((filters.datingFrom ?? -Infinity) > (filters.datingTo ?? Infinity)) {
    throw new BadRequest("from must not be later than to");
  }
  for (const name of FACET_NAMES) {
    const values = params.getAll(name).map((v) => v.trim());
    if (!values.length) continue;
    if (values.includes("")) throw new BadRequest(`${name} is empty`);
    filters[FACETS[name].filter] = values;
  }
  // The index knows names by a normalized key, and places by a label listing all
  // their names ("Guelma / Calama"): accept any spelling, and any one name.
  for (const name of ["nomen", "cognomen"] as const) {
    if (filters[name]) filters[name] = filters[name].flatMap((v) => [v, ...normalizeNameKeys(v)]);
  }
  const matching = (labels: Iterable<string>, wanted: string[], names: (label: string) => string[]) => {
    const set = new Set(wanted.map((w) => w.toLowerCase()));
    const found = [...labels].filter((l) => names(l).some((n) => set.has(n.trim().toLowerCase())));
    // An empty list would mean "no filter".
    return found.length ? found : ["\0"];
  };
  if (filters.placeUris) {
    filters.placeUris = matching(places, filters.placeUris, (l) => [l, ...l.split(" / ")]);
  }
  if (filters.provinceUris) {
    const provinces = new Set(rows.flatMap((r) => r.province ?? []));
    filters.provinceUris = matching(provinces, filters.provinceUris, (l) => [l]);
  }
  return {
    filters,
    limit: integer(params, "limit", 0, maxLimit) ?? defaultLimit,
    offset: integer(params, "offset", 0, 999_999) ?? 0,
  };
}

/** One search result. Fields without a value are left out. */
export function toResult(r: IndexRow) {
  const uri = `${RESOURCE_BASE}inscription/${r.id}`;
  // Labels of persons end in their status, "Unknown (equestrian)".
  const name = (i: number) => {
    const { name: group, status } = r.actors[i] ?? {};
    const label = group ?? r.persons[i];
    const suffix = ` (${status})`;
    return status && label?.endsWith(suffix) ? label.slice(0, -suffix.length) : label;
  };
  const actors = r.actors.map((a, i) => ({
    name: name(i),
    fullName: a.fullName,
    status: a.status,
    statuses: a.statuses,
    positions: a.positions ?? [],
    benefactions: a.benefactions ?? [],
    relationships: (a.relationships ?? []).map((x) => ({
      type: x.type,
      is: x.is,
      has: x.has,
      with: name(x.with),
    })),
  }));
  return {
    id: r.id,
    uri,
    place: r.place,
    province: r.province,
    lat: r.lat,
    lon: r.lon,
    datingFrom: r.datingFrom,
    datingTo: r.datingTo,
    publication: r.publication,
    text: r.text,
    links: r.externalLinks ?? [],
    // Extracted from the text by AI, unlike everything above.
    interpretation: {
      assessment: r.assessment ?? { status: "unassessed" },
      people: actors.slice(0, r.persons.length),
      // Cities, legions, gods … that do something or are related to someone.
      groups: actors.slice(r.persons.length),
      communities: r.communities,
      deities: r.divinityTypes ?? [],
      agesAtDeath: r.ageAtDeath ?? [],
    },
  };
}

const HEADERS = { "Access-Control-Allow-Origin": "*" };

/** Run a handler and turn its result, or a BadRequest, into a JSON response. */
export async function respond(handler: () => Promise<unknown>): Promise<Response> {
  try {
    return Response.json(await handler(), {
      // The index changes only with a deployment, which empties the cache.
      headers: { ...HEADERS, "Cache-Control": "public, max-age=300, s-maxage=86400" },
    });
  } catch (e) {
    const known = e instanceof BadRequest;
    if (!known) console.error("search api:", e);
    return Response.json(
      { error: known ? e.message : "The search failed" },
      { status: known ? 400 : 500, headers: { ...HEADERS, "Cache-Control": "no-store" } },
    );
  }
}
