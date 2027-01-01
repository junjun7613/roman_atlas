import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import ContextView from "@/app/components/epigraphy/ContextView";
import ResourceView from "@/app/components/epigraphy/ResourceView";
import { contextTitle } from "@/app/lib/epigraphy/contexts";
import { findContext } from "@/app/lib/epigraphy/context-index";
import {
  inscriptionIdInUri,
  inscriptionPath,
  ONTOLOGY_DOCS,
} from "@/app/lib/epigraphy/resource-links";

// Our resource URIs (https://epigratlas.com/place/…) are addresses on this site.
// Whatever belongs to one inscription opens it; the rest list their data.
const KINDS = new Set([
  "activity", "agent", "eic", "entity", "entityref", "external-link",
  "graph", "mk", "ontology", "place", "province",
]);

type Props = { params: Promise<{ kind: string; path: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { kind, path } = await params;
  const context = findContext(kind, path);
  return context ? { title: `${contextTitle(context)} — EpigrAtlas` } : {};
}

export default async function ResourcePage({ params }: Props) {
  const { kind, path } = await params;
  if (!KINDS.has(kind)) notFound();
  if (kind === "ontology") redirect(`${ONTOLOGY_DOCS}/epig.html`);
  const id = inscriptionIdInUri(path.join("/"));
  if (id) redirect(inscriptionPath(id));
  const context = findContext(kind, path);
  return context ? <ContextView context={context} /> : <ResourceView />;
}
