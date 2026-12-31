import type { NextRequest } from "next/server";
import {
  isUpdate,
  namesDataset,
  sparqlEndpoints,
  stripSparql,
  usesService,
} from "@/app/lib/epigraphy/sparql-query";

// The public SPARQL endpoint, https://epigratlas.com/sparql (proxy.ts sends the
// requests here). Follows the SPARQL 1.1 Protocol for queries: GET, POST with a
// form, POST with the bare query. One extra parameter: format.
// The dataset is part of the address, e.g. /sparql/network.
export const maxDuration = 60;

const TIMEOUT_S = 25;
const MAX_QUERY = 200_000;
const MAX_RESULT = 20 * 1024 * 1024;

// Short names for links and tools that can't set an Accept header.
const FORMATS: Record<string, string> = {
  json: "application/sparql-results+json",
  xml: "application/sparql-results+xml",
  csv: "text/csv",
  tsv: "text/tab-separated-values",
  ttl: "text/turtle",
  turtle: "text/turtle",
  jsonld: "application/ld+json",
  nt: "application/n-triples",
};
const UNIFIED_GRAPHS = ["himiko", "ref", "atag", "linking"].map((g) => `urn:unified:${g}`);

const HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Cache-Control": "no-store",
  Vary: "Accept",
};
const fail = (status: number, message: string) =>
  new Response(`${message}\n`, {
    status,
    headers: { ...HEADERS, "Content-Type": "text/plain; charset=utf-8" },
  });

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      ...HEADERS,
      "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
      "Access-Control-Allow-Headers": "Accept, Content-Type",
      "Access-Control-Max-Age": "86400",
    },
  });
}

type Context = { params: Promise<{ dataset: string }> };

export async function GET(req: NextRequest, { params }: Context) {
  return answer(req, (await params).dataset, new URLSearchParams(req.nextUrl.searchParams));
}

export async function POST(req: NextRequest, context: Context) {
  const params = new URLSearchParams(req.nextUrl.searchParams);
  const type = (req.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  const body = await req.text();
  if (type === "application/sparql-query") params.append("query", body);
  else if (type === "application/x-www-form-urlencoded") {
    for (const [k, v] of new URLSearchParams(body)) params.append(k, v);
  } else if (type === "application/sparql-update") return fail(403, "This endpoint is read-only");
  else return fail(415, "Send a form with a query field, or application/sparql-query");
  return answer(req, (await context.params).dataset, params);
}

async function answer(req: NextRequest, dataset: string, params: URLSearchParams) {
  if (params.has("update")) return fail(403, "This endpoint is read-only");
  const queries = params.getAll("query");
  if (queries.length !== 1 || !queries[0].trim()) return fail(400, "Send exactly one query");
  const query = queries[0];
  if (query.length > MAX_QUERY) return fail(413, "The query is too long");
  const text = stripSparql(query);
  if (isUpdate(text)) return fail(403, "This endpoint is read-only");
  // Our server would fetch any address it is given.
  if (usesService(text)) return fail(403, "SERVICE is not available here");

  const endpoints = sparqlEndpoints();
  if (!Object.hasOwn(endpoints, dataset)) {
    return fail(400, `Unknown dataset. Choose from: ${Object.keys(endpoints).join(", ")}`);
  }
  const endpoint = endpoints[dataset];
  if (!endpoint) return fail(503, "This dataset is not configured");

  const form = new URLSearchParams({ query, timeout: String(TIMEOUT_S) });
  let chosen = false;
  for (const key of ["default-graph-uri", "named-graph-uri"]) {
    for (const uri of params.getAll(key)) {
      form.append(key, uri);
      chosen = true;
    }
  }
  // The unified view has only named graphs, so a query without GRAPH would find
  // nothing. Make the default graph all of them, unless the client chose.
  if (dataset === "unified" && !chosen && !namesDataset(text)) {
    for (const g of UNIFIED_GRAPHS) {
      form.append("default-graph-uri", g);
      form.append("named-graph-uri", g);
    }
  }

  const format = params.get("format")?.toLowerCase();
  const asked = req.headers.get("accept");
  const accept =
    (format && FORMATS[format]) ||
    (asked && !/^\s*\*\/\*\s*$/.test(asked) && !/text\/html/i.test(asked) ? asked : FORMATS.json);

  const abort = new AbortController();
  // Fuseki stops the query itself; this is for when it doesn't answer at all.
  const timer = setTimeout(() => abort.abort(), (TIMEOUT_S + 10) * 1000);
  try {
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: { Accept: accept },
      body: form,
      cache: "no-store",
      signal: abort.signal,
    });
    // Read it all first: once a response has started, an error can't be reported
    // and a cut-off result would look complete.
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of upstream.body as unknown as AsyncIterable<Uint8Array>) {
      size += chunk.length;
      if (size > MAX_RESULT) {
        // Leaving the loop also closes the connection to Fuseki.
        return fail(413, "The result is larger than 20 MB. Add a LIMIT or narrow the query");
      }
      chunks.push(chunk);
    }
    if (upstream.status === 503) {
      return fail(503, `The query took longer than ${TIMEOUT_S} seconds and was stopped`);
    }
    return new Response(new Blob(chunks as BlobPart[]).stream(), {
      status: upstream.ok || upstream.status < 500 ? upstream.status : 502,
      headers: {
        ...HEADERS,
        "Content-Type": upstream.headers.get("content-type") ?? "text/plain; charset=utf-8",
      },
    });
  } catch {
    return fail(504, "The data server did not respond");
  } finally {
    clearTimeout(timer);
  }
}
