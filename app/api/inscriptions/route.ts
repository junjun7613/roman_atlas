import type { NextRequest } from "next/server";
import { searchRows } from "@/app/lib/epigraphy/local-search";
import { RESOURCE_BASE } from "@/app/lib/epigraphy/namespace";
import { loadIndex, parseSearch, respond, toResult } from "@/app/lib/epigraphy/search-api";

// GET /api/inscriptions?place=Calama&from=100&to=200 — see /developers.
export const GET = (req: NextRequest) =>
  respond(async () => {
    const index = await loadIndex();
    const params = req.nextUrl.searchParams;
    const { filters, limit, offset } = parseSearch(params, index, {
      defaultLimit: 20,
      maxLimit: 500,
    });
    const found = searchRows(index.rows, filters);
    const end = offset + limit;
    const next = new URLSearchParams(params);
    next.set("offset", String(end));
    return {
      total: found.length,
      limit,
      offset,
      next: limit && end < found.length ? `${RESOURCE_BASE}api/inscriptions?${next}` : null,
      dataFrom: index.generatedAt,
      results: found.slice(offset, end).map(toResult),
    };
  });
