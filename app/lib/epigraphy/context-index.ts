import index from "@/public/data/index/contexts.json";
import type { EntityContext } from "./contexts";

// For server components only: the file lists every mention of every context.
const byPath = new Map(
  (index.contexts as unknown as EntityContext[]).map((c) => [c.path, c]),
);

/** The entity in context at this address, e.g. "eic", ["position", …]. */
export function findContext(kind: string, path: string[]): EntityContext | undefined {
  try {
    return byPath.get([kind, ...path].map(decodeURIComponent).join("/"));
  } catch {
    return undefined; // malformed %-escape
  }
}
