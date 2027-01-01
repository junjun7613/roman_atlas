// SearchFilters describes the faceted query that the client-side search engine
// (local-search.ts) evaluates against the in-memory index. The original
// epigraphy-search project also had SPARQL query builders here for a Fuseki
// backend; roman_atlas's coordinate-mode search is fully client-side, so only
// the filter type and the small pure helper below are kept.

export type SearchFilters = {
  keyword?: string;
  placeUris?: string[];
  provinceUris?: string[];
  datingFrom?: number;
  datingTo?: number;
  socialStatuses?: string[];
  // Controlled position name, e.g. "duovir" for duovir / IIvir / duumvir.
  positionCanonicals?: string[];
  positionAbstracts?: string[];
  positionNormalizeds?: string[];
  // What the office is limited to (flamen *of Ammaedara*, *of Augustus*, *III*):
  // one filter per type of epig:CareerAttributeType. They have to hold for the
  // same office as the position filters above.
  positionCommunities?: string[];
  positionRegions?: string[];
  positionUnits?: string[];
  positionCults?: string[];
  positionIterations?: string[];
  positionStatuses?: string[];
  positionDuties?: string[];
  positionOthers?: string[];
  benefactionTypes?: string[];
  objectTypes?: string[];
  relationshipTypes?: string[];
  // What the person is to someone else ("son": is somebody's son) …
  relationshipRoles?: string[];
  // … and whom they have ("son": has a son).
  relationshipCounterparts?: string[];
  communityTypes?: string[];
  // Deity/divinity names attested on the inscription, kept independent of the
  // person-name facets (a deity is its own element, not part of a person name).
  divinityTypes?: string[];
  // Normalized search keys (NOT raw display strings). When both nomen and
  // cognomen are set, the match is same-person: a single person on the
  // inscription must satisfy both.
  nomen?: string[];
  cognomen?: string[];
  // Person, benefaction and relationship filters must all hold for one actor
  // unless this is set; then it is enough that the inscription mentions each.
  mentionedAnywhere?: boolean;
  limit?: number;
  offset?: number;
};

function nonEmpty<T>(arr: T[] | undefined): arr is T[] {
  return Array.isArray(arr) && arr.length > 0;
}

export function hasAnyFilter(f: SearchFilters): boolean {
  return (
    !!(f.keyword && f.keyword.trim()) ||
    nonEmpty(f.placeUris) ||
    nonEmpty(f.provinceUris) ||
    f.datingFrom !== undefined ||
    f.datingTo !== undefined ||
    nonEmpty(f.socialStatuses) ||
    nonEmpty(f.positionCanonicals) ||
    nonEmpty(f.positionAbstracts) ||
    nonEmpty(f.positionNormalizeds) ||
    nonEmpty(f.positionCommunities) ||
    nonEmpty(f.positionRegions) ||
    nonEmpty(f.positionUnits) ||
    nonEmpty(f.positionCults) ||
    nonEmpty(f.positionIterations) ||
    nonEmpty(f.positionStatuses) ||
    nonEmpty(f.positionDuties) ||
    nonEmpty(f.positionOthers) ||
    nonEmpty(f.benefactionTypes) ||
    nonEmpty(f.objectTypes) ||
    nonEmpty(f.relationshipTypes) ||
    nonEmpty(f.relationshipRoles) ||
    nonEmpty(f.relationshipCounterparts) ||
    nonEmpty(f.communityTypes) ||
    nonEmpty(f.divinityTypes) ||
    nonEmpty(f.nomen) ||
    nonEmpty(f.cognomen)
  );
}
