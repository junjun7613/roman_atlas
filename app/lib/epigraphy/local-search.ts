import type { SearchFilters } from "./queries";

export type ActorPosition = {
  normalized?: string;
  abstract?: string;
  canonical?: string;
};

export type ActorBenefaction = {
  type?: string;
  objects?: string[];
  text?: string;
};

// One person (or group) on the inscription with everything attributed to them,
// so several conditions can be required of the same actor. Empty fields are
// omitted from the index. Entries for persons come first, in the same order as
// `IndexRow.persons`; groups follow and carry their own `name`.
export type Actor = {
  name?: string;
  nomen?: string[];
  cognomen?: string[];
  status?: string;
  positions?: ActorPosition[];
  benefactions?: ActorBenefaction[];
  relationships?: string[];
};

// A benefaction cost paired with its benefaction type, so the stats panel can
// break cost aggregates down by type. Emitted by build-search-index.mjs only
// for benefactions whose cost_numeric parses to a finite number.
export type BenefactionCost = {
  type?: string;
  cost: number;
};

export type IndexRow = {
  id: string;
  place?: string;
  province?: string;
  text?: string;
  publication?: string;
  datingFrom?: number;
  datingTo?: number;
  lat?: number;
  lon?: number;
  socialStatuses: string[];
  positionCanonicals: string[];
  positionAbstracts: string[];
  positionNormalizeds: string[];
  benefactionTypes: string[];
  objectTypes: string[];
  relationshipTypes: string[];
  communityTypes: string[];
  // Numeric-stats fields (not facets) for the client-side statistics panel.
  // Older indexes built before these were added won't carry them, so treat
  // them as optional and default to [] when consuming.
  ageAtDeath?: number[];
  divinityTypes?: string[];
  benefactionCosts?: BenefactionCost[];
  persons: string[];
  actors: Actor[];
  careers: string[];
  benefactions: string[];
  relationships: string[];
  communities: string[];
  // External-database deep-links (EDCS, SIRAR, …) baked into the index from the
  // SPARQL endpoint. Absent on rows with no links and on older indexes.
  externalLinks?: ExternalLinkRow[];
};

// A single external-database link as stored in the index. `url` is ready to use;
// `id` is the database's own identifier (may be null).
export type ExternalLinkRow = {
  db: string;
  id: string | null;
  url: string;
};

export type IndexPlace = {
  label: string;
  province?: string;
  lat?: number;
  lon?: number;
};

export type NameVocab = {
  key: string;
  display: string;
  count: number;
};

export type FacetVocab = {
  province: string[];
  place: IndexPlace[];
  socialStatus: string[];
  positionCanonical: string[];
  positionAbstract: string[];
  positionNormalized: string[];
  benefactionType: string[];
  objectType: string[];
  relationshipType: string[];
  communityType: string[];
  divinityType: string[];
  nomen: NameVocab[];
  cognomen: NameVocab[];
};

export type InscriptionsBundle = {
  generatedAt: string;
  count: number;
  inscriptions: IndexRow[];
};

export type FacetsBundle = {
  generatedAt: string;
  // Number of inscriptions-<i>.json chunk files to load. Older indexes built
  // before chunking won't have this; the client falls back to a single file.
  chunkCount?: number;
  facets: FacetVocab;
};

// place URI is just the label in this dataset (no real URIs locally), so
// SearchPanel's URI-based filters (placeUris/provinceUris) carry the label.
// The TagMultiSelect option `value` is the label too, which keeps the
// surface unchanged when we wire it up.

type Test<T> = (x: T) => boolean;

// Case-insensitive membership test, or null when the filter is not set.
function oneOf(wanted: string[] | undefined): Test<string> | null {
  if (!wanted?.length) return null;
  const set = new Set(wanted.map((w) => w.toLowerCase()));
  return (v) => set.has(v.toLowerCase());
}

function containsOneOf(wanted: string[] | undefined): Test<string> | null {
  if (!wanted?.length) return null;
  const needles = wanted.map((w) => w.toLowerCase());
  return (v) => {
    const lower = v.toLowerCase();
    return needles.some((n) => lower.includes(n));
  };
}

const some = (values: (string | undefined)[] | undefined, test: Test<string>) =>
  !!values?.some((v) => v !== undefined && test(v));

const all =
  <T>(tests: (Test<T> | null)[]): Test<T> =>
  (x) =>
    tests.every((t) => !t || t(x));

type CompiledFilters = {
  // Conditions on the inscription itself.
  row: Test<IndexRow>;
  // Conditions on one actor; null when no such filter is set.
  actor: Test<Actor> | null;
  // Type and object have to hold for one and the same benefaction.
  benefaction: Test<ActorBenefaction> | null;
};

// Filters that describe an actor rather than the inscription.
const ACTOR_FILTERS = [
  "nomen",
  "cognomen",
  "socialStatuses",
  "positionCanonicals",
  "positionAbstracts",
  "positionNormalizeds",
  "benefactionTypes",
  "objectTypes",
  "relationshipTypes",
] as const satisfies (keyof SearchFilters)[];

/** Whether `mentionedAnywhere` can make a difference for these filters. */
export function combinesActorFilters(f: SearchFilters): boolean {
  const set = ACTOR_FILTERS.filter((k) => f[k]?.length);
  // Nomen and cognomen always refer to one person.
  return set.some((k) => k !== "nomen" && k !== "cognomen") && set.length > 1;
}

function compile(f: SearchFilters): CompiledFilters {
  const place = f.placeUris?.length ? new Set(f.placeUris) : null;
  const province = f.provinceUris?.length ? new Set(f.provinceUris) : null;
  const keyword = f.keyword?.trim().toLowerCase();
  const community = oneOf(f.communityTypes);
  const divinity = oneOf(f.divinityTypes);

  const nomen = oneOf(f.nomen);
  const cognomen = oneOf(f.cognomen);
  const status = oneOf(f.socialStatuses);
  const canonical = oneOf(f.positionCanonicals);
  const abstract = oneOf(f.positionAbstracts);
  const normalized = oneOf(f.positionNormalizeds);
  const benefactionType = oneOf(f.benefactionTypes);
  const object = containsOneOf(f.objectTypes);
  const relationship = oneOf(f.relationshipTypes);

  const nameTests: (Test<Actor> | null)[] = [
    nomen && ((a) => some(a.nomen, nomen)),
    cognomen && ((a) => some(a.cognomen, cognomen)),
  ];
  const hasName = nameTests.some(Boolean);
  const matchesName = all(nameTests);

  const rowTests: (Test<IndexRow> | null)[] = [
    place && ((r) => !!r.place && place.has(r.place)),
    province && ((r) => !!r.province && province.has(r.province)),
    f.datingFrom !== undefined
      ? (r) => r.datingTo !== undefined && r.datingTo >= f.datingFrom!
      : null,
    f.datingTo !== undefined
      ? (r) => r.datingFrom !== undefined && r.datingFrom <= f.datingTo!
      : null,
    keyword
      ? (r) =>
          [r.id, r.text ?? "", r.place ?? "", r.province ?? "", r.publication ?? ""]
            .join(" ")
            .toLowerCase()
            .includes(keyword)
      : null,
    community && ((r) => some(r.communityTypes, community)),
    divinity && ((r) => some(r.divinityTypes, divinity)),
  ];

  if (f.mentionedAnywhere) {
    rowTests.push(
      hasName ? (r) => r.actors.some(matchesName) : null,
      status && ((r) => some(r.socialStatuses, status)),
      canonical && ((r) => some(r.positionCanonicals, canonical)),
      abstract && ((r) => some(r.positionAbstracts, abstract)),
      normalized && ((r) => some(r.positionNormalizeds, normalized)),
      benefactionType && ((r) => some(r.benefactionTypes, benefactionType)),
      object && ((r) => some(r.objectTypes, object)),
      relationship && ((r) => some(r.relationshipTypes, relationship)),
    );
    return { row: all(rowTests), actor: null, benefaction: null };
  }

  const benefaction =
    benefactionType || object
      ? all<ActorBenefaction>([
          benefactionType && ((b) => some([b.type], benefactionType)),
          object && ((b) => some(b.objects, object)),
        ])
      : null;
  const actorTests: (Test<Actor> | null)[] = [
    ...nameTests,
    status && ((a) => some([a.status], status)),
    canonical && ((a) => some(a.positions?.map((p) => p.canonical), canonical)),
    abstract && ((a) => some(a.positions?.map((p) => p.abstract), abstract)),
    normalized && ((a) => some(a.positions?.map((p) => p.normalized), normalized)),
    benefaction && ((a) => !!a.benefactions?.some(benefaction)),
    relationship && ((a) => some(a.relationships, relationship)),
  ];
  return {
    row: all(rowTests),
    actor: actorTests.some(Boolean) ? all(actorTests) : null,
    benefaction,
  };
}

const matches = (r: IndexRow, c: CompiledFilters): boolean =>
  c.row(r) && (!c.actor || r.actors.some(c.actor));

export function searchRows(rows: IndexRow[], f: SearchFilters): IndexRow[] {
  const compiled = compile(f);
  const out = rows.filter((r) => matches(r, compiled));
  // Stable order by EDCS-ID
  out.sort((a, b) => a.id.localeCompare(b.id));
  return out;
}

export type ActorMatch = { name: string; facts: string[] };

/**
 * Who satisfies the actor filters on a matching row, and through what —
 * the reason the row is in the results. Empty when no such filter is set or
 * when conditions may be met by different actors.
 */
export function explainMatch(row: IndexRow, f: SearchFilters): ActorMatch[] {
  const { actor, benefaction } = compile(f);
  if (!actor) return [];
  const canonical = oneOf(f.positionCanonicals);
  const abstract = oneOf(f.positionAbstracts);
  const normalized = oneOf(f.positionNormalizeds);
  const relationship = oneOf(f.relationshipTypes);
  return row.actors.flatMap((a, i) => {
    if (!actor(a)) return [];
    const positions = (a.positions ?? [])
      .filter(
        (p) =>
          (canonical && some([p.canonical], canonical)) ||
          (abstract && some([p.abstract], abstract)) ||
          (normalized && some([p.normalized], normalized)),
      )
      .map((p) => p.normalized ?? p.canonical ?? p.abstract ?? "");
    const benefactions = benefaction
      ? (a.benefactions ?? [])
          .filter(benefaction)
          .map((b) => [b.type, b.objects?.join(", ")].filter(Boolean).join(" / "))
      : [];
    const relationships = relationship
      ? (a.relationships ?? []).filter(relationship).map((t) => `${t} relationship`)
      : [];
    return {
      // Person labels already include the social status.
      name: a.name ?? row.persons[i],
      facts: [...new Set([...positions, ...benefactions, ...relationships])],
    };
  });
}

export type FacetKindLocal =
  | "province"
  | "place"
  | "socialStatus"
  | "positionCanonical"
  | "positionAbstract"
  | "positionNormalized"
  | "benefactionType"
  | "objectType"
  | "relationshipType"
  | "communityType"
  | "divinityType"
  | "nomen"
  | "cognomen";

const FILTER_OF = {
  province: "provinceUris",
  place: "placeUris",
  socialStatus: "socialStatuses",
  positionCanonical: "positionCanonicals",
  positionAbstract: "positionAbstracts",
  positionNormalized: "positionNormalizeds",
  benefactionType: "benefactionTypes",
  objectType: "objectTypes",
  relationshipType: "relationshipTypes",
  communityType: "communityTypes",
  divinityType: "divinityTypes",
  nomen: "nomen",
  cognomen: "cognomen",
} as const satisfies Record<FacetKindLocal, keyof SearchFilters>;

const FACET_KINDS = Object.keys(FILTER_OF) as FacetKindLocal[];

const actorNames = (r: IndexRow, kind: "nomen" | "cognomen") =>
  r.actors.flatMap((a) => a[kind] ?? []);

// Every value of a facet mentioned on the inscription.
const ROW_VALUES: Record<
  FacetKindLocal,
  (r: IndexRow) => (string | undefined)[] | undefined
> = {
  province: (r) => [r.province],
  place: (r) => [r.place],
  socialStatus: (r) => r.socialStatuses,
  positionCanonical: (r) => r.positionCanonicals,
  positionAbstract: (r) => r.positionAbstracts,
  positionNormalized: (r) => r.positionNormalizeds,
  benefactionType: (r) => r.benefactionTypes,
  objectType: (r) => r.objectTypes,
  relationshipType: (r) => r.relationshipTypes,
  communityType: (r) => r.communityTypes,
  divinityType: (r) => r.divinityTypes,
  nomen: (r) => actorNames(r, "nomen"),
  cognomen: (r) => actorNames(r, "cognomen"),
};

// The values one actor contributes; facets not listed describe the inscription.
// `gifts` are the actor's benefactions that satisfy the benefaction filters.
const ACTOR_VALUES: Partial<
  Record<
    FacetKindLocal,
    (a: Actor, gifts: ActorBenefaction[]) => (string | undefined)[] | undefined
  >
> = {
  socialStatus: (a) => [a.status],
  positionCanonical: (a) => a.positions?.map((p) => p.canonical),
  positionAbstract: (a) => a.positions?.map((p) => p.abstract),
  positionNormalized: (a) => a.positions?.map((p) => p.normalized),
  benefactionType: (_a, gifts) => gifts.map((g) => g.type),
  objectType: (_a, gifts) => gifts.flatMap((g) => g.objects ?? []),
  relationshipType: (a) => a.relationships,
  nomen: (a) => a.nomen,
  cognomen: (a) => a.cognomen,
};

/**
 * Per facet, how many inscriptions would match if that value were the facet's
 * only selection, given the other filters. When filters have to hold for one
 * actor, only values of actors meeting the rest are counted.
 */
export function facetCounts(
  rows: IndexRow[],
  f: SearchFilters,
): Record<FacetKindLocal, Map<string, number>> {
  const result = {} as Record<FacetKindLocal, Map<string, number>>;
  for (const kind of FACET_KINDS) {
    const counts = new Map<string, number>();
    const compiled = compile({ ...f, [FILTER_OF[kind]]: undefined });
    const { actor, benefaction } = compiled;
    const actorValues = actor && ACTOR_VALUES[kind];
    for (const r of rows) {
      if (!matches(r, compiled)) continue;
      const values = actorValues
        ? r.actors
            .filter(actor)
            .flatMap(
              (a) =>
                actorValues(
                  a,
                  (benefaction
                    ? a.benefactions?.filter(benefaction)
                    : a.benefactions) ?? [],
                ) ?? [],
            )
        : ROW_VALUES[kind](r);
      for (const v of new Set(values)) {
        if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
      }
    }
    result[kind] = counts;
  }
  return result;
}
