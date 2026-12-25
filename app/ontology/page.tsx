"use client";

import { useEffect } from "react";
import { RESOURCE_BASE } from "@/app/lib/epigraphy/namespace";
import { ONTOLOGY_DOCS, resourceHref } from "@/app/lib/epigraphy/resource-links";

// The epig: namespace, https://epigratlas.com/ontology#Term. The term is in the
// fragment, which only the browser sees, so the redirect happens here.
export default function OntologyPage() {
  const docs = `${ONTOLOGY_DOCS}/epig.html`;
  useEffect(() => {
    const { hash } = window.location;
    window.location.replace(
      (hash.length > 1 && resourceHref(`${RESOURCE_BASE}ontology${hash}`)) || docs,
    );
  }, [docs]);
  return (
    <p className="p-8 text-sm">
      Opening the <a href={docs} className="text-primary underline">ontology documentation</a>…
    </p>
  );
}
