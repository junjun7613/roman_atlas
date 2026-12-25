import { EPIG, RESOURCE_BASE } from "./namespace";

// Where to send someone who clicks a resource URI in SPARQL results.

export const isEdcsId = (s: string) => /^EDCS-\d{8}$/.test(s);

export const inscriptionPath = (id: string) => `/inscription/${id}`;

export function inscriptionIdFromPath(pathname: string): string | null {
  const id = pathname.replace(/^\/inscription\//, "");
  return isEdcsId(id) ? id : null;
}

export const inscriptionIdInUri = (uri: string): string | null =>
  uri.match(/EDCS-\d{8}(?!\d)/)?.[0] ?? null;

// Published ontology documentation. Terms have anchors like #epig-PersonReference;
// for a term newer than the page, the browser just opens its top.
export const ONTOLOGY_DOCS = "https://junjun7613.github.io/HIMIKO_ontology/ontology";
const TERM_NAMESPACES: [namespace: string, page: string, prefix: string][] = [
  [EPIG, "epig.html", "epig"],
  ["urn:himiko:ontology:physical:tei:", "himiko.html", "hmktei"],
  ["urn:himiko:ontology:physical:", "himiko.html", "hmkp"],
  ["urn:himiko:ontology:intrinsic:", "himiko.html", "hmki"],
  ["urn:himiko:ontology:interpretation:", "himiko.html", "hmkia"],
  ["urn:himiko:ontology:extrinsic:", "himiko.html", "hmke"],
];

/**
 * Link target for a URI, or null if there is nothing to open.
 *
 * URIs of an inscription, and of its persons, statements, graphs and texts,
 * contain its EDCS-ID, so they open that inscription. Ontology terms open their
 * documentation. Our other resources (places, activities …) have a page listing
 * their data; other urn:himiko: URIs have none.
 */
export function resourceHref(uri: string): string | null {
  for (const [namespace, page, prefix] of TERM_NAMESPACES) {
    if (uri.startsWith(namespace)) {
      const term = encodeURIComponent(uri.slice(namespace.length));
      return `${ONTOLOGY_DOCS}/${page}#${prefix}-${term}`;
    }
  }
  const ours = uri.startsWith(RESOURCE_BASE);
  if (ours || uri.startsWith("urn:himiko:")) {
    const id = inscriptionIdInUri(uri);
    if (id) return inscriptionPath(id);
    return ours ? uri.slice(RESOURCE_BASE.length - 1) : null;
  }
  return /^https?:\/\//.test(uri) ? uri : null;
}
