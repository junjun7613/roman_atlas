import type { NextRequest } from "next/server";
import { facetCounts } from "@/app/lib/epigraphy/local-search";
import { facetKind, loadIndex, parseSearch, respond } from "@/app/lib/epigraphy/search-api";

// GET /api/inscriptions/values?field=status — the values a filter can take and
// how many inscriptions each would find, given the other filters.
export const GET = (req: NextRequest) =>
  respond(async () => {
    const index = await loadIndex();
    const params = req.nextUrl.searchParams;
    const field = params.get("field");
    const kind = facetKind(field);
    const { filters, limit, offset } = parseSearch(params, index, {
      defaultLimit: 1000,
      maxLimit: 20_000,
      extra: ["field"],
    });
    const values = [...facetCounts(index.rows, filters, [kind])[kind]]
      .map(([value, count]) => ({ value, count }))
      .sort((a, b) => b.count - a.count || (a.value < b.value ? -1 : 1));
    return {
      field,
      total: values.length,
      limit,
      offset,
      dataFrom: index.generatedAt,
      values: values.slice(offset, offset + limit),
    };
  });
