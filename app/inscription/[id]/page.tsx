import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EpigraphyApp from "@/app/components/epigraphy/EpigraphyApp";
import { RDF_FORMATS } from "@/app/lib/epigraphy/inscription-rdf";
import { RESOURCE_BASE } from "@/app/lib/epigraphy/namespace";
import { isEdcsId } from "@/app/lib/epigraphy/resource-links";

// The stable address of one inscription, e.g. /inscription/EDCS-26500905.
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  if (!isEdcsId(id)) return {};
  return {
    title: `${id} — EpigrAtlas`,
    // <link rel="alternate">: tells programs where the same data is as RDF.
    alternates: {
      types: Object.fromEntries(
        Object.entries(RDF_FORMATS).map(([ext, type]) => [type, `${RESOURCE_BASE}inscription/${id}.${ext}`]),
      ),
    },
  };
}

export default async function InscriptionPage({ params }: Props) {
  const { id } = await params;
  if (!isEdcsId(id)) notFound();
  return <EpigraphyApp />;
}
