import { NextResponse, type NextRequest } from "next/server";
import { negotiateRdf } from "@/app/lib/epigraphy/inscription-rdf";
import { inscriptionIdFromPath } from "@/app/lib/epigraphy/resource-links";

export function proxy(req: NextRequest) {
  return req.nextUrl.pathname.startsWith("/sparql") ? sparql(req) : inscription(req);
}

// /sparql is both the query page and a standard SPARQL endpoint. A request that
// carries a query is for the endpoint, unless it is a browser opening a link;
// an explicit format wins even then. /sparql/network etc. query one dataset: in
// the path, because some clients add "?query=" to the endpoint's address as is.
function sparql(req: NextRequest) {
  const { pathname, searchParams } = req.nextUrl;
  const dataset = pathname.split("/")[2];
  const page =
    (req.method === "GET" || req.method === "HEAD") &&
    (!searchParams.has("query") ||
      (!searchParams.has("format") && /text\/html/i.test(req.headers.get("accept") ?? "")));
  if (page) {
    return dataset ? NextResponse.redirect(new URL("/sparql", req.url)) : NextResponse.next();
  }
  const url = req.nextUrl.clone();
  url.pathname = `/api/sparql/protocol/${dataset || "unified"}`;
  return NextResponse.rewrite(url);
}

// The URI of an inscription names the inscription itself. Clients that prefer
// RDF are sent to the document describing it; everyone else gets the page.
function inscription(req: NextRequest) {
  const id = inscriptionIdFromPath(req.nextUrl.pathname);
  const format = id && negotiateRdf(req.headers.get("accept") ?? "");
  if (!format) return NextResponse.next();
  const res = NextResponse.redirect(new URL(`/inscription/${id}.${format}`, req.url), 303);
  res.headers.set("Vary", "Accept");
  res.headers.set("Access-Control-Allow-Origin", "*");
  return res;
}

export const config = {
  matcher: [
    "/sparql",
    "/sparql/:dataset",
    // Only when RDF is mentioned, so ordinary page views don't pay for it.
    {
      source: "/inscription/:id",
      has: [{ type: "header", key: "accept", value: ".*(text/turtle|application/ld\\+json).*" }],
    },
  ],
};
