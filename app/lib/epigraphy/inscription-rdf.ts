import { EPIG, RESOURCE_BASE } from "./namespace";

// One inscription as RDF, at /inscription/EDCS-26500905.ttl and .jsonld.
// next.config.ts maps those addresses to app/api/rdf; proxy.ts sends clients
// that ask the plain inscription URI for RDF there.
export const RDF_FORMATS = {
  ttl: "text/turtle",
  jsonld: "application/ld+json",
} as const;
export type RdfFormat = keyof typeof RDF_FORMATS;

/**
 * The format to answer an Accept header with, or null for the HTML page. RDF
 * only wins if it is named and preferred to HTML, so browsers get the page.
 */
export function negotiateRdf(accept: string): RdfFormat | null {
  const q = new Map<string, number>();
  for (const part of accept.toLowerCase().split(",")) {
    const [type, ...params] = part.split(";").map((s) => s.trim());
    const weight = params.find((p) => p.startsWith("q="));
    const value = weight ? Number(weight.slice(2)) : 1;
    q.set(type, Number.isFinite(value) ? value : 0);
  }
  const html = Math.max(q.get("text/html") ?? 0, q.get("application/xhtml+xml") ?? 0);
  let best: RdfFormat | null = null;
  let bestQ = 0;
  for (const format of Object.keys(RDF_FORMATS) as RdfFormat[]) {
    const value = q.get(RDF_FORMATS[format]) ?? 0;
    if (value > bestQ) [best, bestQ] = [format, value];
  }
  return bestQ > html ? best : null;
}

/**
 * Everything the network dataset says about one inscription:
 * - its own graphs (catalogue data, interpretation), including replaced
 *   versions of statements, which prov:wasRevisionOf identifies
 * - the provenance of those graphs and the acts that made them. An act's
 *   hmkia:revises is left out: corpus-wide passes list thousands of others.
 *   Who took part in an act is a blank node that the data repeats, up to
 *   hundreds of times, so it is rebuilt here once per agent and role
 * - its assessment: status of the inscription and its entities, and the acts
 */
export function inscriptionRdfQuery(id: string): string {
  const inscription = `<${RESOURCE_BASE}inscription/${id}>`;
  const provenance = `GRAPH <${RESOURCE_BASE}graph/provenance>`;
  const assessment = `GRAPH <${RESOURCE_BASE}graph/assessment-status>`;
  return `
    PREFIX epig: <${EPIG}>
    PREFIX hmkp: <urn:himiko:ontology:physical:>
    PREFIX hmki: <urn:himiko:ontology:intrinsic:>
    PREFIX hmkia: <urn:himiko:ontology:interpretation:>
    PREFIX prov: <http://www.w3.org/ns/prov#>
    PREFIX hico: <http://purl.org/emmedi/hico/>
    PREFIX owl: <http://www.w3.org/2002/07/owl#>
    PREFIX rdfs: <http://www.w3.org/2000/01/rdf-schema#>
    PREFIX schema: <https://schema.org/>
    PREFIX xsd: <http://www.w3.org/2001/XMLSchema#>
    CONSTRUCT {
      ?s ?p ?o .
      ?act prov:qualifiedAssociation _:who .
      _:who a ?association ; prov:agent ?agent ; prov:hadRole ?role .
    } WHERE {
      {
        ${provenance} { ?g epig:interpretsInscription ${inscription} }
        GRAPH ?g { ?s ?p ?o }
      } UNION {
        ${provenance} { ?s epig:interpretsInscription ${inscription} ; ?p ?o }
      } UNION {
        ${provenance} {
          ?g epig:interpretsInscription ${inscription} ;
             prov:wasGeneratedBy|prov:wasInfluencedBy ?s .
          ?s ?p ?o
          FILTER(?p NOT IN (hmkia:revises, prov:qualifiedAssociation))
        }
      } UNION {
        SELECT DISTINCT ?act ?association ?agent ?role WHERE {
          ${provenance} {
            ?g epig:interpretsInscription ${inscription} ;
               prov:wasGeneratedBy|prov:wasInfluencedBy ?act .
            ?act prov:qualifiedAssociation ?who .
            ?who a ?association ; prov:agent ?agent .
            OPTIONAL { ?who prov:hadRole ?role }
          }
        }
      } UNION {
        BIND(${inscription} AS ?s)
        ${assessment} { ?s ?p ?o }
      } UNION {
        ${assessment} { ?s hmkia:assesses ${inscription} ; ?p ?o }
      } UNION {
        ${provenance} { ?g epig:interpretsInscription ${inscription} }
        GRAPH ?g { ?s a ?type }
        ${assessment} { ?s ?p ?o }
      }
    }`;
}
