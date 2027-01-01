import OBJECT_TYPES from "./object-types.json";

const LABELS: Record<string, string> = OBJECT_TYPES;

// Subtype label -> label of its category ("statue" -> "monument"). Subtypes that
// share the label of their category ("monument.unspecified") have no entry.
const CATEGORY_OF = new Map(
  Object.entries(LABELS).flatMap(([key, label]) => {
    const category = LABELS[key.split(".")[0]];
    return category !== label ? [[label, category] as const] : [];
  }),
);
const CONTROLLED = new Set(Object.values(LABELS));

/**
 * Object types with each category directly followed by its subtypes. Values
 * outside the controlled categories (the extractor's own wording) come last.
 */
export function objectTypeTree(
  values: string[],
): { value: string; parent?: string }[] {
  const present = new Set(values);
  const parentOf = (v: string) => {
    const category = CATEGORY_OF.get(v);
    return category !== undefined && present.has(category) ? category : undefined;
  };
  const sorted = [...present].sort((a, b) => a.localeCompare(b));
  const top = sorted.filter((v) => parentOf(v) === undefined);
  return [
    ...top.filter((v) => CONTROLLED.has(v)),
    ...top.filter((v) => !CONTROLLED.has(v)),
  ].flatMap((value) => [
    { value },
    ...sorted
      .filter((v) => parentOf(v) === value)
      .map((v) => ({ value: v, parent: value })),
  ]);
}
