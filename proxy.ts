import { NextResponse, type NextRequest } from "next/server";
import { negotiateRdf } from "@/app/lib/epigraphy/inscription-rdf";
import { inscriptionIdFromPath } from "@/app/lib/epigraphy/resource-links";

// The URI of an inscription names the inscription itself. Clients that prefer
// RDF are sent to the document describing it; everyone else gets the page.
export function proxy(req: NextRequest) {
  const id = inscriptionIdFromPath(req.nextUrl.pathname);
  const format = id && negotiateRdf(req.headers.get("accept") ?? "");
  if (!format) return NextResponse.next();
  const res = NextResponse.redirect(new URL(`/inscription/${id}.${format}`, req.url), 303);
  res.headers.set("Vary", "Accept");
  res.headers.set("Access-Control-Allow-Origin", "*");
  return res;
}

// Runs only when RDF is mentioned, so ordinary page views don't pay for it.
export const config = {
  matcher: [
    {
      source: "/inscription/:id",
      has: [{ type: "header", key: "accept", value: ".*(text/turtle|application/ld\\+json).*" }],
    },
  ],
};
