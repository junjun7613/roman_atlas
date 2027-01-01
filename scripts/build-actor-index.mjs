#!/usr/bin/env node
// Refresh everything the search index says about people — persons, careers,
// benefactions, relationships, communities — from the himiko SPARQL endpoint.
//
// Rewrites public/data/index/ in place. Fields that describe the inscription
// itself (place, province, text, publication, dating, coordinates, external
// links) are kept from the existing index; coordinates aren't in the endpoint.
//
// Besides the flat per-inscription arrays, each row gets `actors`: who holds
// which positions and made which benefactions. That is what lets the search
// require one person to satisfy several conditions at once.
//
// Run: npm run data:actors (reads FUSEKI_SPARQL_ENDPOINT from .env.local)

import { readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { normalizeNameKeys } from "./name-normalize.mjs";
import { describeLinks, knownCoordinates, linkContexts, loadContexts } from "./contexts.mjs";

const INDEX_DIR = join(
  dirname(fileURLToPath(import.meta.url)),
  "..",
  "public",
  "data",
  "index",
);
const ENDPOINT = process.env.FUSEKI_SPARQL_ENDPOINT;
if (!ENDPOINT) {
  console.error("Set FUSEKI_SPARQL_ENDPOINT (in .env.local)");
  process.exit(1);
}

// Emperors' entities in context are in another dataset of the same server.
const EIC_ENDPOINT =
  process.env.EIC_SPARQL_ENDPOINT ?? new URL("/entity_in_context/sparql", ENDPOINT).href;

const EPIG = "https://epigratlas.com/ontology#";
const INTR = "urn:himiko:ontology:intrinsic:";
const PREFIXES = `
  PREFIX epig: <${EPIG}>
  PREFIX intr: <${INTR}>
  PREFIX prov: <http://www.w3.org/ns/prov#>
  PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
`;

// The bulk queries return tens of MB and the server sometimes drops the
// connection midway, so retry a couple of times.
async function select(body, { attempts = 3, endpoint = ENDPOINT } = {}) {
  for (let i = 1; ; i++) {
    try {
      return await selectOnce(body, endpoint);
    } catch (e) {
      if (i === attempts) throw e;
      console.warn(`Query failed (${e.message}); retrying`);
      await new Promise((r) => setTimeout(r, 2000 * i));
    }
  }
}

async function selectOnce(body, endpoint) {
  const res = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/sparql-results+json",
    },
    body: `query=${encodeURIComponent(PREFIXES + body)}`,
  });
  if (!res.ok) throw new Error(`SPARQL failed: ${res.status} ${await res.text()}`);
  return (await res.json()).results.bindings;
}

const localName = (uri) => uri.split(/[#/:]/).pop();
const edcsOf = (uri) => uri.match(/\/(EDCS-[^/]+)/)?.[1];
// ".../person/12" -> 12, ".../career/3_v1" -> 3
const ordinal = (uri) => Number(uri.match(/\/(\d+)(?:_v\d+)?$/)?.[1] ?? 0);
const num = (x) => (x == null || x === "" || !Number.isFinite(Number(x)) ? null : Number(x));

function uniqSorted(values) {
  return [...new Set(values.filter(Boolean).map((v) => String(v).trim()))]
    .filter(Boolean)
    .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));
}

// Picks the extraction run to use per inscription, by the same rule as
// queryInscriptionNetwork in app/utils/sparql.ts (see LATEST RUN there): the
// run with the most recent interpretation act not shared with another run.
async function latestRuns() {
  const runs = new Map(); // edcsId -> graph[]
  for (const b of await select(`
    SELECT DISTINCT ?run ?insc WHERE {
      GRAPH ?m { ?run epig:interpretsInscription ?insc }
      FILTER(CONTAINS(STR(?run), "/claude/"))
    }`)) {
    const id = b.insc.value.split("/").pop();
    if (!runs.has(id)) runs.set(id, []);
    runs.get(id).push(b.run.value);
  }

  const multi = [...runs.values()].filter((g) => g.length > 1);
  const acts = new Map(); // graph -> Map<act, time>
  const graphs = multi.flat();
  for (let i = 0; i < graphs.length; i += 1000) {
    const values = graphs.slice(i, i + 1000).map((g) => `<${g}>`).join(" ");
    for (const b of await select(`
      SELECT DISTINCT ?run ?act ?time WHERE {
        VALUES ?run { ${values} }
        GRAPH ?m { { ?run prov:wasGeneratedBy ?act } UNION { ?run prov:wasInfluencedBy ?act } }
        GRAPH ?a { ?act prov:startedAtTime ?time }
      }`)) {
      if (!acts.has(b.run.value)) acts.set(b.run.value, new Map());
      acts.get(b.run.value).set(b.act.value, Date.parse(b.time.value));
    }
  }
  // Without times every choice below would silently fall back to the extract
  // date (this happened when the predicate was renamed on 2026-12-07).
  if (multi.length > 0 && acts.size === 0) {
    throw new Error("no act times found; has the provenance schema changed?");
  }

  const latest = new Map();
  for (const [id, candidates] of runs) {
    const lastOwnAct = (g) =>
      Math.max(
        -Infinity,
        ...[...(acts.get(g) ?? [])]
          .filter(([act]) => !candidates.some((o) => o !== g && acts.get(o)?.has(act)))
          .map(([, time]) => time),
      );
    const ranked = candidates
      .map((g) => ({ g, t: candidates.length > 1 ? lastOwnAct(g) : 0 }))
      .sort((a, b) => (a.t === b.t ? (a.g < b.g ? 1 : -1) : b.t > a.t ? 1 : -1));
    latest.set(id, ranked[0].g);
  }
  console.log(`${latest.size} inscriptions, ${multi.length} with several runs`);
  return latest;
}

// All resources of one class as edcsId -> [{ uri, <property>: [values] }],
// limited to the chosen run and to versions not revised or withdrawn within it.
async function resources(type, properties, latest, revised) {
  const bindings = await select(`
    SELECT ?g ?s ?p ?o WHERE {
      VALUES ?p { ${properties.join(" ")} }
      GRAPH ?g { ?s a epig:${type} ; ?p ?o }
    }`);
  const byUri = new Map();
  for (const { g, s, p, o } of bindings) {
    const id = edcsOf(s.value);
    if (latest.get(id) !== g.value || revised.has(`${g.value} ${s.value}`)) continue;
    if (!byUri.has(s.value)) byUri.set(s.value, { id, uri: s.value });
    const key = localName(p.value);
    (byUri.get(s.value)[key] ??= []).push(o.value);
  }
  const byId = new Map();
  for (const r of byUri.values()) {
    if (!byId.has(r.id)) byId.set(r.id, []);
    byId.get(r.id).push(r);
  }
  for (const list of byId.values()) list.sort((a, b) => ordinal(a.uri) - ordinal(b.uri));
  console.log(`${type}: ${byUri.size}`);
  return byId;
}

// What a benefaction gave comes from the controlled categories, which can be
// corrected in the editor. The extractor's own type (epig:objectType, "other"
// for 40% of them) is used only where nothing has been classified.
// "…/object/structure.temple" is shown as "temple" and found under both
// "structure" and "temple". object-types.json holds the English labels of
// epig:ObjectCategory in epig_ontology.ttl, except that a subtype which only
// says the object could not be determined ("monument.unspecified",
// "unknown.illegible") has the label of its category.
const OBJECT_TYPES = JSON.parse(
  await readFile(new URL("../app/lib/epigraphy/object-types.json", import.meta.url), "utf8"),
);
const objectTypeName = (uri) => {
  const name = uri.split("/").pop();
  return OBJECT_TYPES[name] ?? name;
};
function objectTypeOf(o) {
  if (!o.objectCategory) return [];
  const category = objectTypeName(o.objectCategory[0]);
  return [{ category, label: o.objectSubtype ? objectTypeName(o.objectSubtype[0]) : category }];
}

// uri -> { status, outcome, stale } for everything that has been assessed, i.e.
// not "unassessed". See "Assessment status" in app/utils/sparql.ts.
async function assessments() {
  const bindings = await select(`
    PREFIX hmkia: <urn:himiko:ontology:interpretation:>
    SELECT ?s ?status ?outcome ?stale WHERE {
      GRAPH <https://epigratlas.com/graph/assessment-status> {
        ?s hmkia:assessmentStatus ?status .
        OPTIONAL { ?s hmkia:judgeOutcome ?outcome }
        OPTIONAL { ?s hmkia:staleAssessmentStatus ?stale }
        FILTER(?status != hmkia:status_unassessed || BOUND(?stale))
      }
    }`);
  const name = (b) => b && localName(b.value).replace(/^(status|outcome)_/, "");
  console.log(`${bindings.length} assessed resources`);
  return new Map(
    bindings.map((b) => [
      b.s.value,
      compact({ status: name(b.status), outcome: name(b.outcome), stale: name(b.stale) }),
    ]),
  );
}

// Drop empty values so the index stays small.
const compact = (o) =>
  Object.fromEntries(
    Object.entries(o).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && v.length === 0)),
  );

// uri -> fields whose current value was entered by a person, for persons,
// communities and statements. The assessment status cannot show these: it is
// that of the least checked field, so one corrected field leaves an item
// "unassessed". Fields are JSON names ("age_at_death") for persons and
// communities, whose replaced values are kept in the history graph, and
// property names ("objectText") for statements, which are versioned as a whole.
// "*" stands for the whole item: added by a person, or no field recorded.
const MANUAL = `GRAPH <https://epigratlas.com/graph/provenance> { ?act epig:activityType "manual_edit" }`;
async function corrections(latest) {
  const [influenced, history, versions] = await Promise.all([
    select(`SELECT ?g ?s ?act ?p WHERE {
      ${MANUAL}
      VALUES ?p { prov:wasInfluencedBy prov:wasGeneratedBy }
      GRAPH ?g { ?s ?p ?act }
      FILTER(CONTAINS(STR(?s), "/entityref/"))
    }`),
    select(`SELECT ?entity ?old ?by WHERE {
      { SELECT DISTINCT ?entity WHERE {
        ${MANUAL} GRAPH ?h { ?x prov:wasInvalidatedBy ?act ; prov:specializationOf ?entity }
      } }
      GRAPH ?g { ?old prov:specializationOf ?entity ; prov:wasInvalidatedBy ?by }
    }`),
    // Every version of each statement that has one made by a person; for an
    // object of a benefaction (…/0_v1/object/2) or an attribute of an office
    // ?part is its own node.
    select(`SELECT DISTINCT ?g ?v ?part ?p ?o ?by WHERE {
      { SELECT DISTINCT ?g ?s WHERE {
        ${MANUAL} GRAPH ?g { ?s prov:wasGeneratedBy ?act }
        FILTER(CONTAINS(STR(?s), "/mk/"))
      } }
      GRAPH ?g {
        ?s (prov:wasRevisionOf|^prov:wasRevisionOf)* ?v .
        ?v prov:wasGeneratedBy ?by ; (epig:hasObjectStatement|epig:careerAttribute)? ?part .
        ?part ?p ?o
      }
      FILTER(STRSTARTS(STR(?p), STR(epig:)) && ?p != epig:hasObjectStatement && ?p != epig:careerAttribute
             && ?p != epig:objectCategorySource && ?p != epig:positionCanonicalSource)
    }`),
  ]);
  const manual = new Set(
    (await select(`SELECT ?act WHERE { ${MANUAL} }`)).map((b) => b.act.value),
  );
  const fields = new Map(); // uri -> Set of fields
  const add = (uri, field) => fields.set(uri, (fields.get(uri) ?? new Set()).add(field));

  // "…/person/0/age_at_death/1": the 2nd replaced value. The current value is
  // the one that replaced the last of them.
  const last = new Map();
  for (const { entity, old, by } of history) {
    const [, field, n] = old.value.slice(entity.value.length).split("/");
    const key = `${entity.value} ${field}`;
    if (!last.has(key) || Number(n) > last.get(key).n) {
      last.set(key, { n: Number(n), entity: entity.value, field, by: by.value });
    }
  }
  const recorded = new Set(history.map((h) => `${h.entity.value} ${h.by.value}`));
  for (const { g, s, p, act } of influenced) {
    if (latest.get(edcsOf(s.value)) !== g.value) continue;
    if (localName(p.value) === "wasGeneratedBy") add(s.value, "*");
    else if (!recorded.has(`${s.value} ${act.value}`)) add(s.value, "*");
    else {
      for (const l of last.values()) {
        if (l.entity === s.value && l.by === act.value) add(s.value, l.field);
      }
    }
  }

  const statements = new Map(); // "g …/benefaction/0" -> version number -> { uri, by, values }
  for (const { g, v, part, p, o, by } of versions) {
    if (latest.get(edcsOf(v.value)) !== g.value) continue;
    const [, base, n] = v.value.match(/^(.*)_v(\d+)$/);
    if (!statements.has(base)) statements.set(base, new Map());
    const all = statements.get(base);
    if (!all.has(Number(n))) all.set(Number(n), { uri: v.value, by: by.value, values: {} });
    const { values } = all.get(Number(n));
    (values[localName(p.value)] ??= new Set()).add(`${part.value.slice(v.value.length)} ${o.value}`);
  }
  const text = (version, field) => [...(version.values[field] ?? [])].sort().join("\n");
  for (const versionsOf of statements.values()) {
    const list = [...versionsOf].sort(([a], [b]) => a - b).map(([, version]) => version);
    const current = list.at(-1);
    if (manual.has(list[0].by)) add(current.uri, "*");
    for (let i = 1; i < list.length; i++) {
      if (!manual.has(list[i].by)) continue;
      for (const field of new Set([...Object.keys(list[i - 1].values), ...Object.keys(list[i].values)])) {
        if (
          text(list[i], field) !== text(list[i - 1], field) &&
          text(list[i], field) === text(current, field)
        ) {
          add(current.uri, field);
        }
      }
    }
  }
  console.log(`${fields.size} items corrected by a person`);
  return new Map([...fields].map(([uri, set]) => [uri, set.has("*") ? ["*"] : [...set].sort()]));
}

// The name on the stone: rdfs:label is its readable form, given only when it
// differs from the spelling (intr:surfaceForm).
const fullName = (p) => p.label?.[0] || p.surfaceForm?.[0];

// The usual name ("Caracalla"), known for emperors and their families, whose
// full name includes all their titles. "Geta (emperor)" loses the addition
// because labels already give the social status.
const usualName = (p) => p.normalizedForm?.[0]?.replace(/ \((Roman )?emperor\)$/, "");

// Social statuses come from the controlled statements, which can be corrected
// in the editor, not from the free text of the first extraction
// (epig:socialStatus). "ordo.senator" with rank "clarissimus" is found under
// both "senator" and "senator-clarissimus"; labels show the latter.
function statusOf(statement) {
  const uri = statement.socialStatusSubtype?.[0] ?? statement.socialStatusCategory?.[0];
  const name = localName(uri).split(".").pop().replaceAll("_", "-");
  const base = name === "unspecified" ? "unknown" : name;
  const rank = statement.statusRank?.[0];
  return { base, full: rank ? `${base}-${rank}` : base };
}

// Facet -> local name of epig:CareerAttributeType. Same in local-search.ts.
const ATTRIBUTE_TYPE = {
  positionCommunity: "community",
  positionRegion: "region",
  positionUnit: "unit",
  positionCult: "cult",
  positionIteration: "iteration",
  positionStatus: "status",
  positionDuty: "duty",
  positionOther: "other",
};
// What an office is limited to ("Ammaedara", the 2nd time). `text` is the
// wording, given only when the normalized value differs from it.
function attributeOf(a) {
  const text = a.careerAttributeText?.[0];
  const value = a.careerAttributeNormalized?.[0] ?? text;
  const type = a.careerAttributeType?.[0];
  if (!value || !type) return [];
  return [compact({
    type: localName(type).replace(/^attribute_/, ""),
    value,
    text: text === value ? undefined : text,
  })];
}

function interpretation(row, contexts, positionReferences, persons, statuses, deities, careers, attributes, benefactions, objects, relationships, communities, assessed, corrected) {
  const nameOf = new Map();
  for (const p of persons) nameOf.set(p.uri, usualName(p) || fullName(p) || "?");
  for (const d of deities) nameOf.set(d.uri, d.normalizedForm?.[0] || d.surfaceForm?.[0] || "?");
  for (const c of communities) nameOf.set(c.uri, c.normalizedForm?.[0] || c.surfaceForm?.[0] || "?");

  const statusesOf = new Map(
    persons.map((p) => [
      p.uri,
      (p.hasSocialStatusStatement ?? [])
        .toSorted((a, b) => ordinal(a) - ordinal(b))
        .flatMap((uri) => statuses.get(uri) ?? []),
    ]),
  );
  const statusLabel = (p) =>
    [...new Set(statusesOf.get(p.uri).map((s) => s.full))].join(", ") || undefined;

  // Actors 0..n-1 are the persons, in the order of the row's `persons` labels.
  // Groups and gods (or an unstated agent) follow and carry their own `name`.
  const actors = new Map();
  for (const p of persons) {
    actors.set(p.uri, {
      fullName: fullName(p) === nameOf.get(p.uri) ? undefined : fullName(p),
      nomen: normalizeNameKeys(p.nomen?.[0]),
      cognomen: normalizeNameKeys(p.cognomen?.[0]),
      status: statusLabel(p),
      statuses: uniqSorted(statusesOf.get(p.uri).flatMap((s) => [s.base, s.full])),
      positions: [],
      benefactions: [],
      relationships: [],
    });
  }
  const actor = (uri) => {
    if (!actors.has(uri)) {
      actors.set(uri, {
        name: nameOf.get(uri) ?? "(agent not stated)",
        nomen: [],
        cognomen: [],
        positions: [],
        benefactions: [],
        relationships: [],
      });
    }
    return actors.get(uri);
  };

  const personOrder = new Map(persons.map((p, i) => [p.uri, i]));
  const orderedCareers = careers.toSorted(
    (a, b) =>
      (personOrder.get(a.subject?.[0]) ?? 0) - (personOrder.get(b.subject?.[0]) ?? 0) ||
      (num(a.order?.[0]) ?? 0) - (num(b.order?.[0]) ?? 0),
  );
  const careerLines = [];
  const careerUris = [];
  const careerItems = [];
  for (const c of orderedCareers) {
    const name = c.positionNormalized?.[0] || c.positionText?.[0] || c.positionAbstract?.[0];
    const limits = (c.careerAttribute ?? [])
      .toSorted((x, y) => ordinal(x) - ordinal(y))
      .flatMap((uri) => attributes.get(uri) ?? []);
    // Same format as positionLabel in local-search.ts.
    const label = name && limits.length > 0
      ? `${name} [${limits.map((a) => `${a.type}: ${a.value}`).join("; ")}]`
      : name;
    for (const s of c.subject ?? []) {
      actor(s).positions.push(
        compact({
          normalized: c.positionNormalized?.[0],
          abstract: c.positionAbstract?.[0],
          canonical: c.positionCanonical && localName(c.positionCanonical[0]),
          attributes: limits,
        }),
      );
      if (label) {
        careerLines.push(`${nameOf.get(s) ?? "?"}: ${label}`);
        careerUris.push(c.uri);
        careerItems.push({ uri: c.uri, subject: s });
      }
    }
  }

  const benefactionLines = [];
  for (const b of benefactions) {
    const type = b.benefactionType?.[0];
    const text = b.objectText?.[0];
    const classified = [
      ...objectTypeOf(b),
      ...(b.hasObjectStatement ?? [])
        .toSorted((x, y) => ordinal(x) - ordinal(y))
        .flatMap((uri) => objects.get(uri) ?? []),
    ];
    const objectTypes = uniqSorted(
      classified.length > 0
        ? classified.flatMap((o) => [o.category, o.label])
        : (b.objectType ?? []),
    );
    const objectLabel = classified.length > 0
      ? [...new Set(classified.map((o) => o.label))].join(", ")
      : b.objectType?.[0];
    const agents = b.agent ?? [""];
    for (const a of agents) actor(a).benefactions.push(compact({ type, objects: objectTypes, text }));
    const object = [objectLabel, text].filter(Boolean).join(" ");
    benefactionLines.push(
      `${agents.map((a) => nameOf.get(a) ?? "?").join(", ")}: ${type ?? "?"}${object ? ` / ${object}` : ""}`,
    );
  }

  // "source —[family/son]→ target" reads "source is the son of target", so the
  // property goes to the source as `is` and to the target as `has`. `with` is
  // the other party's index in `actors`.
  for (const r of relationships) {
    const [source, target] = [r.source?.[0], r.target?.[0]];
    if (!source || !target) continue;
    const [from, to] = [actor(source), actor(target)];
    const type = r.relationshipType?.[0];
    const role = r.relationshipProperty?.[0];
    const order = [...actors.keys()];
    from.relationships.push(compact({ type, is: role, with: order.indexOf(target) }));
    to.relationships.push(compact({ type, has: role, with: order.indexOf(source) }));
  }

  const all = [...actors.values()];
  const positions = all.flatMap((a) => a.positions);
  const gifts = all.flatMap((a) => a.benefactions);

  // Assessments and corrections by position in the row's label arrays.
  const byItem = (values) => {
    const byIndex = (uris) =>
      Object.fromEntries(
        uris.map((uri, i) => [i, values.get(uri)]).filter(([, a]) => a),
      );
    const items = Object.fromEntries(
      Object.entries({
        persons: byIndex(persons.map((p) => p.uri)),
        careers: byIndex(careerUris),
        benefactions: byIndex(benefactions.map((b) => b.uri)),
        relationships: byIndex(relationships.map((r) => r.uri)),
        communities: byIndex(communities.map((c) => c.uri)),
      }).filter(([, m]) => Object.keys(m).length > 0),
    );
    return Object.keys(items).length > 0 ? items : undefined;
  };
  return {
    itemAssessments: byItem(assessed),
    itemCorrections: byItem(corrected),
    itemContexts: linkContexts({
      row, contexts, persons, positions: positionReferences, careers: careerItems,
      nameOf: (uri) => nameOf.get(uri) ?? "?",
    }),
    socialStatuses: uniqSorted(all.flatMap((a) => a.statuses ?? [])),
    positionCanonicals: uniqSorted(positions.map((p) => p.canonical)),
    positionAbstracts: uniqSorted(positions.map((p) => p.abstract)),
    positionNormalizeds: uniqSorted(positions.map((p) => p.normalized)),
    benefactionTypes: uniqSorted(gifts.map((g) => g.type)),
    objectTypes: uniqSorted(gifts.flatMap((g) => g.objects ?? [])),
    relationshipTypes: uniqSorted(relationships.map((r) => r.relationshipType?.[0])),
    relationshipRoles: uniqSorted(relationships.map((r) => r.relationshipProperty?.[0])),
    communityTypes: uniqSorted(communities.map((c) => c.communityType?.[0])),
    ageAtDeath: persons.map((p) => num(p.ageAtDeath?.[0])).filter((n) => n != null),
    // Gods come in two forms until the migration is complete: DeityReference
    // (new) and persons marked isDivinity (old; deified emperors stay so).
    divinityTypes: uniqSorted([
      ...deities.map((d) => d.normalizedForm?.[0] || d.surfaceForm?.[0]),
      ...persons.filter((p) => p.isDivinity?.[0] === "true").map((p) => p.divinityType?.[0]),
    ]),
    benefactionCosts: benefactions
      .map((b) => ({ type: b.benefactionType?.[0], cost: num(b.costNumeric?.[0]) }))
      .filter((b) => b.cost != null),
    persons: persons.map((p) =>
      statusLabel(p) ? `${nameOf.get(p.uri)} (${statusLabel(p)})` : nameOf.get(p.uri),
    ),
    actors: all.map(compact),
    careers: careerLines,
    benefactions: benefactionLines,
    relationships: relationships.map((r) => {
      const property = r.relationshipProperty?.[0];
      return `${nameOf.get(r.source?.[0]) ?? "?"} —[${r.relationshipType?.[0] ?? "rel"}${property ? `/${property}` : ""}]→ ${nameOf.get(r.target?.[0]) ?? "?"}`;
    }),
    communities: communities.map((c) =>
      c.communityType ? `${nameOf.get(c.uri)} (${c.communityType[0]})` : nameOf.get(c.uri),
    ),
  };
}

// Name vocabulary: normalized key -> commonest spelling, #inscriptions.
function nameVocab(personsById, property) {
  const agg = new Map();
  for (const persons of personsById.values()) {
    const seen = new Set();
    for (const p of persons) {
      const raw = p[property]?.[0];
      for (const key of normalizeNameKeys(raw)) {
        if (!agg.has(key)) agg.set(key, { count: 0, displays: new Map() });
        const e = agg.get(key);
        e.displays.set(raw, (e.displays.get(raw) ?? 0) + 1);
        if (!seen.has(key)) e.count++;
        seen.add(key);
      }
    }
  }
  return [...agg]
    .map(([key, { count, displays }]) => ({
      key,
      display: [...displays].reduce((best, d) => (d[1] > best[1] ? d : best))[0],
      count,
    }))
    .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key));
}

async function main() {
  const facetsPath = join(INDEX_DIR, "facets.json");
  const facetsFile = JSON.parse(await readFile(facetsPath, "utf-8"));
  const chunks = await Promise.all(
    Array.from({ length: facetsFile.chunkCount }, async (_, i) => {
      const path = join(INDEX_DIR, `inscriptions-${i}.json`);
      return { path, data: JSON.parse(await readFile(path, "utf-8")) };
    }),
  );

  const [latest, revisions, assessed] = await Promise.all([
    latestRuns(),
    // Replaced by a newer version, or withdrawn without one.
    select(`SELECT ?g ?old WHERE {
      GRAPH ?g { { ?new prov:wasRevisionOf ?old } UNION { ?old prov:wasInvalidatedBy ?act } }
    }`),
    assessments(),
  ]);
  const corrected = await corrections(latest);
  const revised = new Set(revisions.map((b) => `${b.g.value} ${b.old.value}`));
  const load = (type, properties) => resources(type, properties, latest, revised);

  const [persons, careers, attributeStatements, positionReferences] = await Promise.all([
    load("PersonReference", [
      "rdfs:label", "intr:surfaceForm", "intr:normalizedForm", "epig:nomen", "epig:cognomen",
      "epig:hasSocialStatusStatement", "epig:ageAtDeath", "epig:isDivinity", "epig:divinityType",
      "intr:referencesEntityInContext",
    ]),
    load("CareerStatement", [
      "epig:subject", "epig:order", "epig:positionText", "epig:positionNormalized",
      "epig:positionAbstract", "epig:positionCanonical", "epig:careerAttribute",
    ]),
    load("CareerAttributeStatement", [
      "epig:careerAttributeType", "epig:careerAttributeText", "epig:careerAttributeNormalized",
    ]),
    load("PositionReference", ["intr:surfaceForm", "intr:referencesEntityInContext"]),
  ]);
  const [benefactions, objectStatements] = await Promise.all([
    load("BenefactionStatement", [
      "epig:agent", "epig:benefactionType", "epig:objectType", "epig:objectText",
      "epig:objectCategory", "epig:objectSubtype", "epig:costNumeric", "epig:hasObjectStatement",
    ]),
    load("BenefactionObjectStatement", ["epig:objectCategory", "epig:objectSubtype"]),
  ]);
  const [relationships, communities, deities, statusStatements] = await Promise.all([
    load("RelationshipStatement", [
      "epig:source", "epig:target", "epig:relationshipType", "epig:relationshipProperty",
    ]),
    load("CommunityReference", ["intr:surfaceForm", "intr:normalizedForm", "epig:communityType"]),
    load("DeityReference", ["intr:surfaceForm", "intr:normalizedForm"]),
    load("SocialStatusStatement", [
      "epig:socialStatusCategory", "epig:socialStatusSubtype", "epig:statusRank",
    ]),
  ]);
  const statuses = new Map(
    [...statusStatements.values()].flat().map((s) => [s.uri, statusOf(s)]),
  );
  const attributes = new Map(
    [...attributeStatements.values()].flat().map((a) => [a.uri, attributeOf(a)]),
  );
  const objects = new Map(
    [...objectStatements.values()].flat().map((o) => [o.uri, objectTypeOf(o)]),
  );

  const contextsPath = join(INDEX_DIR, "contexts.json");
  const previous = await readFile(contextsPath, "utf-8").then(JSON.parse, () => null);
  const contexts = await loadContexts({
    select,
    eicEndpoint: EIC_ENDPOINT,
    provinces: facetsFile.facets.province,
    known: knownCoordinates(previous),
  });

  const generatedAt = new Date().toISOString();
  const rows = [];
  // Inscriptions whose text is just "?" were never interpreted (36 of them as
  // of 2026-12); they get empty fields. Many more would mean a partial result.
  const missing = chunks
    .flatMap((c) => c.data.inscriptions)
    .filter((row) => !latest.has(row.id));
  console.log(`${missing.length} inscriptions without an interpretation`);
  if (missing.length > 500) throw new Error("Endpoint looks incomplete; index not written");
  for (const { data } of chunks) {
    data.generatedAt = generatedAt;
    data.inscriptions = data.inscriptions.map((row) => {
      const { personTuples: _legacy, ...kept } = row;
      const of = (m) => m.get(row.id) ?? [];
      return {
        ...kept,
        ...interpretation(
          row, contexts, of(positionReferences), of(persons), statuses, of(deities), of(careers), attributes, of(benefactions), objects, of(relationships), of(communities), assessed, corrected,
        ),
        assessment: assessed.get(`https://epigratlas.com/inscription/${row.id}`),
      };
    });
    rows.push(...data.inscriptions);
  }

  const byPath = new Map([...contexts.values()].map((c) => [c.path, c]));
  for (const row of rows) if (row.itemContexts) describeLinks(row.itemContexts, byPath);

  const vocab = (field) => uniqSorted(rows.flatMap((r) => r[field]));
  Object.assign(facetsFile, { generatedAt });
  Object.assign(facetsFile.facets, {
    socialStatus: vocab("socialStatuses"),
    positionCanonical: vocab("positionCanonicals"),
    positionAbstract: vocab("positionAbstracts"),
    positionNormalized: vocab("positionNormalizeds"),
    ...Object.fromEntries(
      Object.entries(ATTRIBUTE_TYPE).map(([facet, type]) => [
        facet,
        uniqSorted(
          rows.flatMap((r) => r.actors)
            .flatMap((a) => a.positions ?? [])
            .flatMap((p) => p.attributes ?? [])
            .filter((a) => a.type === type)
            .map((a) => a.value),
        ),
      ]),
    ),
    benefactionType: vocab("benefactionTypes"),
    objectType: vocab("objectTypes"),
    relationshipType: vocab("relationshipTypes"),
    relationshipRole: vocab("relationshipRoles"),
    communityType: vocab("communityTypes"),
    divinityType: vocab("divinityTypes"),
    nomen: nameVocab(persons, "nomen"),
    cognomen: nameVocab(persons, "cognomen"),
  });

  // Everything is fetched and built before the first write, so a failed query
  // never leaves a half-updated index.
  for (const { path, data } of chunks) await writeFile(path, JSON.stringify(data));
  await writeFile(contextsPath, JSON.stringify({ generatedAt, contexts: [...contexts.values()] }, null, 1));
  await writeFile(facetsPath, JSON.stringify(facetsFile, null, 2));
  console.log(`Updated ${rows.length} inscriptions in ${INDEX_DIR}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
