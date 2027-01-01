// Entities in context, as written by scripts/contexts.mjs.

export type ContextMention = {
  id: string;
  person: string;
  // The office, or the emperor's name, as on the stone.
  text?: string;
  place?: string;
  lat?: number;
  lon?: number;
  datingFrom?: number;
  datingTo?: number;
};

// xsd:gYear, gYearMonth or date. possible…reliable is the range a beginning
// falls in; reliableUntil is how long a title is attested, not when it ended.
export type ContextTime = {
  dateSince?: string;
  dateUntil?: string;
  possibleSince?: string;
  reliableSince?: string;
  possibleUntil?: string;
  reliableUntil?: string;
  note?: string;
};

type Common = { path: string; label: string; mentions?: ContextMention[] };
export type OfficeContext = Common & {
  kind: "office";
  office: string;
  place: {
    name: string;
    type: "city" | "province";
    pleiades?: string;
    lat?: number;
    lon?: number;
  };
  cult?: string;
};
export type EmperorContext = Common & {
  kind: "emperor";
  person: string;
  next?: { path: string; label: string };
  time: ContextTime;
};
export type EntityContext = OfficeContext | EmperorContext;

export const contextTitle = (c: EntityContext) =>
  c.kind === "office" ? c.label : `${c.person}, ${c.label}`;

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "0195-12-10" -> "10 Dec AD 195" */
export function formatDate(value: string): string {
  const [year, month, day] = value.split("-").map(Number);
  return [day, month && MONTHS[month - 1], `AD ${year}`].filter(Boolean).join(" ");
}

/** What is known about a period, as label and value. */
export function describeTime(time: ContextTime): [label: string, value: string][] {
  const { dateSince, dateUntil, possibleSince, reliableSince, reliableUntil } = time;
  const rows: [string, string][] = [];
  if (possibleSince && reliableSince) {
    rows.push(["Began", `between ${formatDate(possibleSince)} and ${formatDate(reliableSince)}`]);
  } else {
    rows.push(["Began", dateSince ? formatDate(dateSince) : "not dated"]);
  }
  // Where these are given, dateUntil repeats them and is not an end.
  if (reliableUntil) rows.push(["Attested by", formatDate(reliableUntil)]);
  else if (dateUntil && dateUntil !== reliableSince) rows.push(["Ended", formatDate(dateUntil)]);
  return rows;
}
