import type { AssessmentStatus } from "@/app/utils/sparql";
import type { SearchFilters } from "./queries";
import OBJECT_TYPES from "./object-types.json";

export type ActorPosition = {
  normalized?: string;
  abstract?: string;
  canonical?: string;
  attributes?: PositionAttribute[];
};

// What an office is limited to: a city, a cult, an iteration … `value` is the
// normalized form where there is one ("Ammaedara"), and then `text` is the
// wording ("Ammaedarensium"). Only some offices have been analysed so far;
// the others keep such words in `normalized`.
export type PositionAttribute = {
  type: string;
  value: string;
  text?: string;
};

// Facet -> local name of epig:CareerAttributeType. Same in build-actor-index.mjs.
const ATTRIBUTE_TYPE = {
  positionCommunity: "community",
  positionRegion: "region",
  positionUnit: "unit",
  positionCult: "cult",
  positionIteration: "iteration",
  positionStatus: "status",
  positionDuty: "duty",
  positionOther: "other",
} as const;
type AttributeKind = keyof typeof ATTRIBUTE_TYPE;
const ATTRIBUTE_KINDS = Object.keys(ATTRIBUTE_TYPE) as AttributeKind[];

const attributeValues = (p: ActorPosition, kind: AttributeKind) =>
  (p.attributes ?? []).filter((a) => a.type === ATTRIBUTE_TYPE[kind]).map((a) => a.value);

export type ActorBenefaction = {
  type?: string;
  objects?: string[];
  text?: string;
};

// Seen from one party: `is` when this actor holds the role ("is the son of"),
// `has` when the other party does ("has a son"). `with` indexes `actors`.
export type ActorRelationship = {
  type?: string;
  is?: string;
  has?: string;
  with: number;
};

// One person (or group) on the inscription with everything attributed to them,
// so several conditions can be required of the same actor. Empty fields are
// omitted from the index. Entries for persons come first, in the same order as
// `IndexRow.persons`; groups follow and carry their own `name`.
export type Actor = {
  name?: string;
  // Name with all titles as on the stone, for persons whose label is their usual
  // name instead ("Caracalla").
  fullName?: string;
  nomen?: string[];
  cognomen?: string[];
  // As shown ("senator-clarissimus"), and every value it is found under
  // ("senator" and "senator-clarissimus").
  status?: string;
  statuses?: string[];
  positions?: ActorPosition[];
  benefactions?: ActorBenefaction[];
  relationships?: ActorRelationship[];
};

// A benefaction cost paired with its benefaction type, so the stats panel can
// break cost aggregates down by type. Emitted by build-search-index.mjs only
// for benefactions whose cost_numeric parses to a finite number.
export type BenefactionCost = {
  type?: string;
  cost: number;
};

// `count` is the number of inscriptions that mention it.
export type ContextLink = { path: string; label: string; count: number };

// Row fields listing AI-extracted items, one label per item.
export type ExtractedField =
  | "persons"
  | "careers"
  | "benefactions"
  | "relationships"
  | "communities";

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
  relationshipRoles: string[];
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
  // How far the AI extraction has been checked, for the inscription and for
  // single items (by index in the field's label array). Absent = unassessed.
  assessment?: AssessmentStatus;
  itemAssessments?: Partial<
    Record<ExtractedField, Record<number, AssessmentStatus>>
  >;
  // Fields of single items whose value was entered by a person, whatever the
  // item's status; ["*"] when that is the whole item. See CorrectionPill.
  itemCorrections?: Partial<Record<ExtractedField, Record<number, string[]>>>;
  // Pages about the entities in context that single items mention: the office in
  // its city for careers, the emperor in a certain period for persons.
  itemContexts?: Partial<
    Record<"careers" | "persons", Record<number, ContextLink[]>>
  >;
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
  // Absent from indexes built before offices had attributes.
  positionCommunity?: string[];
  positionRegion?: string[];
  positionUnit?: string[];
  positionCult?: string[];
  positionIteration?: string[];
  positionStatus?: string[];
  positionDuty?: string[];
  positionOther?: string[];
  benefactionType: string[];
  objectType: string[];
  relationshipType: string[];
  relationshipRole: string[];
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

// A controlled object type is matched as a whole ("structure" is not
// "infrastructure"). Any other text is looked for inside the values, because
// unclassified objects keep the extractor's free wording.
const CONTROLLED_OBJECT_TYPES = new Set(Object.values(OBJECT_TYPES));
function objectTypeIn(wanted: string[] | undefined): Test<string> | null {
  if (!wanted?.length) return null;
  const lower = wanted.map((w) => w.toLowerCase());
  const whole = new Set(lower);
  const parts = lower.filter((w) => !CONTROLLED_OBJECT_TYPES.has(w));
  return (v) => {
    const value = v.toLowerCase();
    return whole.has(value) || parts.some((p) => value.includes(p));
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
  // All position filters, on one and the same office; null when none is set.
  position: Test<ActorPosition> | null;
  // Whether `position` has to be met as a whole: only when an attribute is asked
  // for. Otherwise each position filter may be met by another office.
  samePosition: boolean;
  // Type and object have to hold for one and the same benefaction.
  benefaction: Test<ActorBenefaction> | null;
  relationships: RelationshipTests;
};

type RelationshipTests = {
  type: Test<string> | null;
  is: Test<string> | null;
  has: Test<string> | null;
};

// `is` and `has` may be met by different relationships (a freedman who has a
// wife), but the type applies to each of them.
function meetsRelationships(a: Actor, { type, is, has }: RelationshipTests): boolean {
  const any = (role: Test<ActorRelationship>) =>
    !!a.relationships?.some((r) => (!type || some([r.type], type)) && role(r));
  if (!is && !has) return any(() => true);
  return (
    (!is || any((r) => some([r.is], is))) &&
    (!has || any((r) => some([r.has], has)))
  );
}

// Filters that describe an actor rather than the inscription.
const ACTOR_FILTERS = [
  "nomen",
  "cognomen",
  "socialStatuses",
  "positionCanonicals",
  "positionAbstracts",
  "positionNormalizeds",
  "positionCommunities",
  "positionRegions",
  "positionUnits",
  "positionCults",
  "positionIterations",
  "positionStatuses",
  "positionDuties",
  "positionOthers",
  "benefactionTypes",
  "objectTypes",
  "relationshipTypes",
  "relationshipRoles",
  "relationshipCounterparts",
] as const satisfies (keyof SearchFilters)[];

/** Whether `mentionedAnywhere` can make a difference for these filters. */
export function combinesActorFilters(f: SearchFilters): boolean {
  // Nomen and cognomen always refer to one person, and a position and its
  // attributes to one office.
  const onePost = ATTRIBUTE_KINDS.some((kind) => f[FILTER_OF[kind]]?.length);
  const conditions = new Set(
    ACTOR_FILTERS.filter((k) => f[k]?.length).map((k) =>
      k === "cognomen" ? "nomen" : onePost && k.startsWith("position") ? "position" : k,
    ),
  );
  return conditions.size > 1;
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
  const attributes = ATTRIBUTE_KINDS.flatMap((kind) => {
    const test = oneOf(f[FILTER_OF[kind]]);
    return test ? [(p: ActorPosition) => some(attributeValues(p, kind), test)] : [];
  });
  const samePosition = attributes.length > 0;
  const benefactionType = oneOf(f.benefactionTypes);
  const object = objectTypeIn(f.objectTypes);
  const relationships: RelationshipTests = {
    type: oneOf(f.relationshipTypes),
    is: oneOf(f.relationshipRoles),
    has: oneOf(f.relationshipCounterparts),
  };
  const { type: relationshipType, is, has } = relationships;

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

  const position =
    canonical || abstract || normalized || samePosition
      ? all<ActorPosition>([
          canonical && ((p) => some([p.canonical], canonical)),
          abstract && ((p) => some([p.abstract], abstract)),
          normalized && ((p) => some([p.normalized], normalized)),
          ...attributes,
        ])
      : null;

  if (f.mentionedAnywhere) {
    rowTests.push(
      hasName ? (r) => r.actors.some(matchesName) : null,
      status && ((r) => some(r.socialStatuses, status)),
      // "flamen perpetuus of Ammaedara" is one office, whoever held it.
      ...(samePosition
        ? [(r: IndexRow) => r.actors.some((a) => a.positions?.some(position!))]
        : [
            canonical && ((r: IndexRow) => some(r.positionCanonicals, canonical)),
            abstract && ((r: IndexRow) => some(r.positionAbstracts, abstract)),
            normalized && ((r: IndexRow) => some(r.positionNormalizeds, normalized)),
          ]),
      benefactionType && ((r) => some(r.benefactionTypes, benefactionType)),
      object && ((r) => some(r.objectTypes, object)),
      relationshipType && ((r) => some(r.relationshipTypes, relationshipType)),
      is && ((r) => some(r.relationshipRoles, is)),
      has && ((r) => some(r.relationshipRoles, has)),
    );
    return {
      row: all(rowTests),
      actor: null,
      position,
      samePosition,
      benefaction: null,
      relationships,
    };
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
    status && ((a) => some(a.statuses, status)),
    ...(samePosition
      ? [(a: Actor) => !!a.positions?.some(position!)]
      : [
          canonical && ((a: Actor) => some(a.positions?.map((p) => p.canonical), canonical)),
          abstract && ((a: Actor) => some(a.positions?.map((p) => p.abstract), abstract)),
          normalized && ((a: Actor) => some(a.positions?.map((p) => p.normalized), normalized)),
        ]),
    benefaction && ((a) => !!a.benefactions?.some(benefaction)),
    relationshipType || is || has
      ? (a) => meetsRelationships(a, relationships)
      : null,
  ];
  return {
    row: all(rowTests),
    actor: actorTests.some(Boolean) ? all(actorTests) : null,
    position,
    samePosition,
    benefaction,
    relationships,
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

/** "flamen perpetuus [community: Ammaedara]"; same format as the row's `careers`. */
function positionLabel(p: ActorPosition): string {
  const name = p.normalized ?? p.canonical ?? p.abstract ?? "";
  const attributes = (p.attributes ?? []).map((a) => `${a.type}: ${a.value}`).join("; ");
  return attributes ? `${name} [${attributes}]` : name;
}

export type ActorMatch = { name: string; facts: string[] };

/**
 * Who satisfies the actor filters on a matching row, and through what —
 * the reason the row is in the results. Empty when no such filter is set or
 * when conditions may be met by different actors.
 */
export function explainMatch(row: IndexRow, f: SearchFilters): ActorMatch[] {
  const { actor, position, samePosition, benefaction, relationships: rel } = compile(f);
  if (!actor) return [];
  const canonical = oneOf(f.positionCanonicals);
  const abstract = oneOf(f.positionAbstracts);
  const normalized = oneOf(f.positionNormalizeds);
  const nameAt = (i: number) => row.actors[i]?.name ?? row.persons[i] ?? "?";
  return row.actors.flatMap((a, i) => {
    if (!actor(a)) return [];
    const positions = (a.positions ?? [])
      .filter(
        (p) =>
          samePosition
            ? position!(p)
            : (canonical && some([p.canonical], canonical)) ||
              (abstract && some([p.abstract], abstract)) ||
              (normalized && some([p.normalized], normalized)),
      )
      .map(positionLabel);
    const benefactions = benefaction
      ? (a.benefactions ?? [])
          .filter(benefaction)
          .map((b) => [b.type, b.objects?.join(", ")].filter(Boolean).join(" / "))
      : [];
    const relationships =
      rel.type || rel.is || rel.has
        ? (a.relationships ?? [])
            .filter(
              (r) =>
                (!rel.type || some([r.type], rel.type)) &&
                ((!rel.is && !rel.has) ||
                  (rel.is && some([r.is], rel.is)) ||
                  (rel.has && some([r.has], rel.has))),
            )
            .map((r) =>
              r.is ? `${r.is} of ${nameAt(r.with)}` : `${r.has}: ${nameAt(r.with)}`,
            )
        : [];
    return {
      // Person labels already include the social status.
      name: nameAt(i),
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
  | AttributeKind
  | "benefactionType"
  | "objectType"
  | "relationshipType"
  | "relationshipRole"
  | "relationshipCounterpart"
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
  positionCommunity: "positionCommunities",
  positionRegion: "positionRegions",
  positionUnit: "positionUnits",
  positionCult: "positionCults",
  positionIteration: "positionIterations",
  positionStatus: "positionStatuses",
  positionDuty: "positionDuties",
  positionOther: "positionOthers",
  benefactionType: "benefactionTypes",
  objectType: "objectTypes",
  relationshipType: "relationshipTypes",
  relationshipRole: "relationshipRoles",
  relationshipCounterpart: "relationshipCounterparts",
  communityType: "communityTypes",
  divinityType: "divinityTypes",
  nomen: "nomen",
  cognomen: "cognomen",
} as const satisfies Record<FacetKindLocal, keyof SearchFilters>;

const FACET_KINDS = Object.keys(FILTER_OF) as FacetKindLocal[];

const actorNames = (r: IndexRow, kind: "nomen" | "cognomen") =>
  r.actors.flatMap((a) => a[kind] ?? []);

// One entry per attribute facet.
const perAttribute = <T>(make: (kind: AttributeKind) => T) =>
  Object.fromEntries(ATTRIBUTE_KINDS.map((k) => [k, make(k)])) as Record<AttributeKind, T>;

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
  ...perAttribute(
    (kind) => (r: IndexRow) =>
      r.actors.flatMap((a) => a.positions?.flatMap((p) => attributeValues(p, kind)) ?? []),
  ),
  benefactionType: (r) => r.benefactionTypes,
  objectType: (r) => r.objectTypes,
  relationshipType: (r) => r.relationshipTypes,
  relationshipRole: (r) => r.relationshipRoles,
  relationshipCounterpart: (r) => r.relationshipRoles,
  communityType: (r) => r.communityTypes,
  divinityType: (r) => r.divinityTypes,
  nomen: (r) => actorNames(r, "nomen"),
  cognomen: (r) => actorNames(r, "cognomen"),
};

const rolesOfType = (a: Actor, { type }: RelationshipTests) =>
  (a.relationships ?? []).filter((r) => !type || some([r.type], type));

// The values one actor contributes; facets not listed describe the inscription.
// `gifts` are the actor's benefactions that satisfy the benefaction filters, and
// `posts` the offices that count (see facetCounts).
const ACTOR_VALUES: Partial<
  Record<
    FacetKindLocal,
    (
      a: Actor,
      gifts: ActorBenefaction[],
      rel: RelationshipTests,
      posts: ActorPosition[],
    ) => (string | undefined)[] | undefined
  >
> = {
  socialStatus: (a) => a.statuses,
  positionCanonical: (_a, _gifts, _rel, posts) => posts.map((p) => p.canonical),
  positionAbstract: (_a, _gifts, _rel, posts) => posts.map((p) => p.abstract),
  positionNormalized: (_a, _gifts, _rel, posts) => posts.map((p) => p.normalized),
  ...perAttribute(
    (kind) => (_a: Actor, _gifts: ActorBenefaction[], _rel: RelationshipTests, posts: ActorPosition[]) =>
      posts.flatMap((p) => attributeValues(p, kind)),
  ),
  benefactionType: (_a, gifts) => gifts.map((g) => g.type),
  objectType: (_a, gifts) => gifts.flatMap((g) => g.objects ?? []),
  relationshipType: (a, _gifts, rel) =>
    a.relationships
      ?.map((r) => r.type)
      .filter((t) => meetsRelationships(a, { ...rel, type: (x) => x === t })),
  relationshipRole: (a, _gifts, rel) => rolesOfType(a, rel).map((r) => r.is),
  relationshipCounterpart: (a, _gifts, rel) => rolesOfType(a, rel).map((r) => r.has),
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
  kinds: FacetKindLocal[] = FACET_KINDS,
): Record<FacetKindLocal, Map<string, number>> {
  const result = {} as Record<FacetKindLocal, Map<string, number>>;
  for (const kind of kinds) {
    const counts = new Map<string, number>();
    const compiled = compile({ ...f, [FILTER_OF[kind]]: undefined });
    const { actor, position, samePosition, benefaction, relationships } = compiled;
    // An attribute belongs to the office the other position filters describe.
    const onePost = samePosition || kind in ATTRIBUTE_TYPE ? position : null;
    // With no other actor filter, any actor will do.
    const actorValues =
      (!f.mentionedAnywhere || (onePost && kind.startsWith("position"))) &&
      ACTOR_VALUES[kind];
    for (const r of rows) {
      if (!matches(r, compiled)) continue;
      const values = actorValues
        ? r.actors
            .filter((a) => !actor || actor(a))
            .flatMap(
              (a) =>
                actorValues(
                  a,
                  (benefaction
                    ? a.benefactions?.filter(benefaction)
                    : a.benefactions) ?? [],
                  relationships,
                  (onePost ? a.positions?.filter(onePost) : a.positions) ?? [],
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
