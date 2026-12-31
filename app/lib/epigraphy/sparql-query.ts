// What a SPARQL query would do, judged from its text before it reaches Fuseki.

// Datasets a query can be sent to, and the endpoint of each. URLs stay on the
// server. See app/api/sparql/route.ts for what each one holds.
export const sparqlEndpoints = (): Record<string, string | undefined> => ({
  network: process.env.FUSEKI_SPARQL_ENDPOINT,
  "inscription-ref": process.env.INSCRIPTION_REF_SPARQL_ENDPOINT,
  atag: process.env.ATAG_SPARQL_ENDPOINT,
  linking: process.env.LINKING_SPARQL_ENDPOINT,
  unified: process.env.UNIFIED_SPARQL_ENDPOINT,
});

// Comments, strings and IRIs in one expression, so that whichever starts first
// wins: a quote inside a comment opens no string, a # inside an IRI no comment.
const OPAQUE =
  /#[^\n\r]*|"""(?:[^"\\]|\\[\s\S]|"(?!""))*"""|'''(?:[^'\\]|\\[\s\S]|'(?!''))*'''|"(?:[^"\\\n\r]|\\.)*"|'(?:[^'\\\n\r]|\\.)*'|<[^<>"{}|^`\\\s]*>/g;

/**
 * The query without its comments, strings and IRIs, so that what looks like a
 * keyword is one: a SELECT whose comment says "shared with another run" is not
 * a WITH update. It is given twice, as written and with \uXXXX decoded, because
 * SPARQL allows such escapes in keywords too.
 */
export function stripSparql(query: string): string {
  const decoded = query.replace(/\\u([0-9a-f]{4})|\\U([0-9a-f]{8})/gi, (all, a, b) => {
    const code = parseInt(a ?? b, 16);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
  return `${query.replace(OPAQUE, " ")}\n${decoded.replace(OPAQUE, " ")}`;
}

// These take stripped text. Variables (?add) and prefixed names (ex:Add) are
// told apart by the characters around the word.
const hasWord = (text: string, words: string) =>
  new RegExp(`(^|[^\\w?$:@-])(${words})\\b(?!:)`, "i").test(text);
export const isUpdate = (stripped: string) =>
  hasWord(stripped, "INSERT|DELETE|DROP|CLEAR|CREATE|LOAD|MOVE|COPY|ADD|WITH");
export const usesService = (stripped: string) => hasWord(stripped, "SERVICE");
export const namesDataset = (stripped: string) => hasWord(stripped, "FROM");
