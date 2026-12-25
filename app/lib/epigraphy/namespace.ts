// Base of our own resource URIs and of the epig: ontology. It has to match the
// data in the SPARQL endpoints, so change both together. The build scripts in
// scripts/ keep their own copy because they run without the TypeScript build.
export const RESOURCE_BASE = "https://epigratlas.com/";
export const EPIG = `${RESOURCE_BASE}ontology#`;
