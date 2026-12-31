import { inscriptionRdfQuery, RDF_FORMATS, type RdfFormat } from "@/app/lib/epigraphy/inscription-rdf";

// The Fuseki server is far from this function; see app/api/sparql/route.ts.
export const maxDuration = 60;

const CORS = { "Access-Control-Allow-Origin": "*" };
const fail = (status: number, message: string) =>
  new Response(`${message}\n`, {
    status,
    headers: { ...CORS, "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });

type Context = { params: Promise<{ file: string }> };

export async function GET(_req: Request, { params }: Context) {
  const match = (await params).file.match(/^(EDCS-\d{8})\.(ttl|jsonld)$/);
  if (!match) return fail(404, "Not found");
  const id = match[1];
  const type = RDF_FORMATS[match[2] as RdfFormat];

  const endpoint = process.env.FUSEKI_SPARQL_ENDPOINT;
  if (!endpoint) return fail(503, "The data endpoint is not configured");

  const send = () =>
    fetch(endpoint, {
      method: "POST",
      headers: { Accept: type },
      body: new URLSearchParams({ query: inscriptionRdfQuery(id) }),
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
  let body: string;
  try {
    // One retry for a dropped connection; not for a timeout.
    const upstream = await send().catch((e) => {
      if (e instanceof Error && e.name === "TimeoutError") throw e;
      return send();
    });
    if (!upstream.ok) return fail(502, "The data endpoint returned an error");
    body = await upstream.text();
  } catch {
    return fail(504, "The data endpoint did not respond");
  }
  // Every inscription we hold has data, and its URI is in it.
  if (!body.includes(id)) return fail(404, `No data for ${id}`);

  return new Response(body, {
    headers: {
      ...CORS,
      "Content-Type": `${type}; charset=utf-8`,
      "Cache-Control": "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400",
    },
  });
}
