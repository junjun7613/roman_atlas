import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EpigraphyApp from "@/app/components/epigraphy/EpigraphyApp";
import { isEdcsId } from "@/app/lib/epigraphy/resource-links";

// The stable address of one inscription, e.g. /inscription/EDCS-26500905.
type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return isEdcsId(id) ? { title: `${id} — EpigrAtlas` } : {};
}

export default async function InscriptionPage({ params }: Props) {
  const { id } = await params;
  if (!isEdcsId(id)) notFound();
  return <EpigraphyApp />;
}
