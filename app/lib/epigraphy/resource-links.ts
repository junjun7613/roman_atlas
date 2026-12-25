// Where to send someone who clicks a resource URI in SPARQL results.

export const isEdcsId = (s: string) => /^EDCS-\d{8}$/.test(s);

export const inscriptionPath = (id: string) => `/inscription/${id}`;

export function inscriptionIdFromPath(pathname: string): string | null {
  const id = pathname.replace(/^\/inscription\//, "");
  return isEdcsId(id) ? id : null;
}

// Published ontology documentation. Terms have anchors like #epig-PersonReference;
// for a term newer than the page, the browser just opens its top.
const ONTOLOGY_DOCS = "https://junjun7613.github.io/HIMIKO_ontology/ontology";
const TERM_NAMESPACES: [namespace: string, page: string, prefix: string][] = [
  ["http://epigraphic-careers.org/ontology#", "epig.html", "epig"],
  ["urn:himiko:ontology:physical:tei:", "himiko.html", "hmktei"],
  ["urn:himiko:ontology:physical:", "himiko.html", "hmkp"],
  ["urn:himiko:ontology:intrinsic:", "himiko.html", "hmki"],
  ["urn:himiko:ontology:interpretation:", "himiko.html", "hmkia"],
  ["urn:himiko:ontology:extrinsic:", "himiko.html", "hmke"],
];

/**
 * Link target for a URI, or null if there is nothing to open.
 *
 * Our own URIs (http://epigraphic-careers.org/…, urn:himiko:…) don't resolve on
 * the web. Those of an inscription, and of its persons, statements, graphs and
 * texts, contain its EDCS-ID, so they open that inscription. Ontology terms open
 * their documentation. The rest (places, activities …) have no page.
 */
export function resourceHref(uri: string): string | null {
  for (const [namespace, page, prefix] of TERM_NAMESPACES) {
    if (uri.startsWith(namespace)) {
      const term = encodeURIComponent(uri.slice(namespace.length));
      return `${ONTOLOGY_DOCS}/${page}#${prefix}-${term}`;
    }
  }
  if (/^(http:\/\/epigraphic-careers\.org\/|urn:himiko:)/.test(uri)) {
    const id = uri.match(/EDCS-\d{8}(?!\d)/)?.[0];
    return id ? inscriptionPath(id) : null;
  }
  return /^https?:\/\//.test(uri) ? uri : null;
}
