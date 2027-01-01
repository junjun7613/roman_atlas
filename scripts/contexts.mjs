// Entities in context (hmke:EntityInContext): an office as held in one city
// ("flamen perpetuus, Ammaedara") or an emperor while he had a certain title
// ("cos. II"), with every inscription that mentions them. Written to
// public/data/index/contexts.json for the pages at /eic/…; the inscriptions'
// rows link to those pages through `itemContexts`.

const BASE = "https://epigratlas.com/";
const EXTR = "PREFIX hmke: <urn:himiko:ontology:extrinsic:>";
const pathOf = (uri) => uri.slice(BASE.length);
// "…/entity/Septimius_Severus" -> "Septimius Severus"
const nameFromUri = (uri) => decodeURIComponent(uri.split("/").pop()).replaceAll("_", " ");

/** uri -> description, without the mentions. */
export async function loadContexts({ select, eicEndpoint, provinces, known }) {
  const [offices, emperors] = await Promise.all([
    select(`${EXTR} PREFIX owl: <http://www.w3.org/2002/07/owl#>
      SELECT ?e ?label ?office ?place ?placeLabel ?same ?cult WHERE {
        GRAPH <https://epigratlas.com/graph/position-eic> {
          ?e a hmke:EntityInContext ; hmke:roleLabel ?label ;
             hmke:contextualAspectOf/hmke:roleLabel ?office ; hmke:hasLocation ?place .
          ?place rdfs:label ?placeLabel .
          OPTIONAL { ?place owl:sameAs ?same }
          OPTIONAL { ?e epig:cultOf ?cult }
        }
      }`),
    // Kept in a dataset of its own.
    select(`${EXTR}
      SELECT ?e ?label ?of ?next ?p ?o WHERE {
        GRAPH ?g {
          ?e a hmke:EntityInContext ; hmke:roleLabel ?label ; hmke:contextualAspectOf ?of .
          OPTIONAL { ?e hmke:precedes ?next }
          OPTIONAL { ?e hmke:hasTimeSpan ?span . ?span ?p ?o }
        }
      }`, { endpoint: eicEndpoint }),
  ]);
  if (offices.length === 0 || emperors.length === 0) throw new Error("no entities in context found");

  const contexts = new Map();
  for (const b of offices) {
    const name = b.placeLabel.value;
    const isProvince = provinces.some((p) => p.toLowerCase() === name.toLowerCase());
    contexts.set(b.e.value, {
      kind: "office",
      path: pathOf(b.e.value),
      label: b.label.value,
      office: b.office.value,
      place: {
        name,
        type: isProvince ? "province" : "city",
        pleiades: b.same?.value,
        // A province has no single point to show.
        ...(isProvince || !b.same ? {} : await coordinates(b.same.value, known)),
      },
      cult: b.cult && nameFromUri(b.cult.value),
    });
  }
  for (const b of emperors) {
    const c = contexts.get(b.e.value) ?? {
      kind: "emperor",
      path: pathOf(b.e.value),
      label: b.label.value,
      person: nameFromUri(b.of.value),
      next: b.next?.value,
      time: {},
    };
    contexts.set(b.e.value, c);
    const key = b.p?.value.split(/[#:]/).pop();
    if (/^(date|possible|reliable)(Since|Until)$/.test(key)) c.time[key] = b.o.value;
    if (key === "comment") c.time.note = b.o.value;
  }
  for (const c of contexts.values()) {
    if (c.kind !== "emperor") continue;
    const next = contexts.get(c.next);
    c.next = next && { path: next.path, label: next.label };
  }
  console.log(`${contexts.size} entities in context`);
  return contexts;
}

// Coordinates of a city from Pleiades; `known` holds those of the last run.
async function coordinates(uri, known) {
  if (!known.has(uri)) {
    const res = await fetch(`${uri}/json`);
    if (!res.ok) throw new Error(`Pleiades ${uri}: ${res.status}`);
    const [lon, lat] = (await res.json()).reprPoint ?? [];
    known.set(uri, lat == null ? {} : { lat, lon });
  }
  return known.get(uri);
}

/** Coordinates in an earlier contexts.json, by Pleiades URI. */
export const knownCoordinates = (previous) =>
  new Map(
    (previous?.contexts ?? [])
      .filter((c) => c.place?.lat != null)
      .map((c) => [c.place.pleiades, { lat: c.place.lat, lon: c.place.lon }]),
  );

/**
 * Record the mentions in one inscription on the contexts, and return links by
 * index in the row's `careers` and `persons`, or undefined if there are none.
 * A PositionReference has the number of its career: "entityref/EDCS-…/position/1"
 * and "mk/EDCS-…/career/1_v3".
 */
export function linkContexts({ row, contexts, persons, positions, careers, nameOf }) {
  const items = { careers: {}, persons: {} };
  const link = (field, index, uri, mention) => {
    const context = contexts.get(uri);
    if (!context) throw new Error(`${row.id}: unknown context ${uri}`);
    (items[field][index] ??= []).push(context.path);
    (context.mentions ??= []).push({
      id: row.id,
      place: row.place,
      lat: row.lat,
      lon: row.lon,
      datingFrom: row.datingFrom,
      datingTo: row.datingTo,
      ...mention,
    });
  };
  for (const p of positions) {
    for (const uri of p.referencesEntityInContext ?? []) {
      const career = p.uri.replace("/entityref/", "/mk/").replace("/position/", "/career/");
      const index = careers.findIndex((c) => c.uri.replace(/_v\d+$/, "") === career);
      if (index < 0) throw new Error(`no career for ${p.uri}`);
      link("careers", index, uri, {
        person: nameOf(careers[index].subject),
        text: p.surfaceForm?.[0],
      });
    }
  }
  persons.forEach((p, i) => {
    for (const uri of (p.referencesEntityInContext ?? []).toSorted()) {
      link("persons", i, uri, { person: nameOf(p.uri), text: p.surfaceForm?.[0] });
    }
  });
  const used = Object.entries(items).filter(([, m]) => Object.keys(m).length > 0);
  return used.length > 0 ? Object.fromEntries(used) : undefined;
}

/** Turn the paths in a row's `itemContexts` into links with a label and a count. */
export function describeLinks(itemContexts, byPath) {
  for (const links of Object.values(itemContexts)) {
    for (const [i, paths] of Object.entries(links)) {
      links[i] = paths.map((path) => {
        const c = byPath.get(path);
        return {
          path,
          label: c.kind === "office" ? c.place.name : c.label,
          count: new Set(c.mentions.map((m) => m.id)).size,
        };
      });
    }
  }
}
