"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { RESOURCE_BASE } from "@/app/lib/epigraphy/namespace";
import { resourceHref } from "@/app/lib/epigraphy/resource-links";

const LIMIT = 200;

type Term = { type: string; value: string };
type Row = { p: Term; o: Term };

// The data writes non-ASCII letters as they are; the address bar encodes them.
function uriFromPath(pathname: string): string {
  try {
    return RESOURCE_BASE + decodeURI(pathname).slice(1);
  } catch {
    return RESOURCE_BASE + pathname.slice(1);
  }
}

async function select(pattern: string): Promise<Row[]> {
  const r = await fetch("/api/sparql", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      query: `SELECT DISTINCT ?p ?o WHERE { GRAPH ?g { ${pattern} } } LIMIT ${LIMIT}`,
    }),
  });
  if (!r.ok) throw new Error(String(r.status));
  const rows: Row[] = (await r.json()).results.bindings;
  return rows.sort(
    (a, b) => a.p.value.localeCompare(b.p.value) || a.o.value.localeCompare(b.o.value),
  );
}

/** What the SPARQL endpoint says about the resource at this address. */
export default function ResourceView() {
  const uri = uriFromPath(usePathname());
  const [data, setData] = useState<{ own: Row[]; incoming: Row[] } | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    // Characters that cannot occur in an IRI would break out of <…>.
    if (/[<>"{}|\\^`\s]/.test(uri)) {
      setData({ own: [], incoming: [] });
      return;
    }
    let cancelled = false;
    Promise.all([select(`<${uri}> ?p ?o`), select(`?o ?p <${uri}> FILTER(isIRI(?o))`)])
      .then(([own, incoming]) => !cancelled && setData({ own, incoming }))
      .catch(() => !cancelled && setError(true));
    return () => {
      cancelled = true;
    };
  }, [uri]);

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-card px-6 py-8 text-foreground">
      <Link href="/" className="font-display text-3xl text-primary">
        EpigrAtlas
      </Link>
      <h1 className="mt-6 break-all font-mono text-sm">{uri}</h1>
      {error ? (
        <p className="mt-6 text-sm text-destructive">Failed to load the data.</p>
      ) : !data ? (
        <p className="mt-6 text-sm text-muted-foreground">Loading…</p>
      ) : data.own.length + data.incoming.length === 0 ? (
        <p className="mt-6 text-sm">No data for this resource.</p>
      ) : (
        <>
          <Rows title="Data" rows={data.own} />
          <Rows title="Referred to by" rows={data.incoming} />
        </>
      )}
    </main>
  );
}

function Rows({ title, rows }: { title: string; rows: Row[] }) {
  if (rows.length === 0) return null;
  return (
    <section className="mt-6">
      <h2 className="font-semibold">{title}</h2>
      <dl className="mt-2 grid gap-x-6 gap-y-2 text-sm md:grid-cols-[14rem_1fr]">
        {rows.map(({ p, o }, i) => (
          <div key={i} className="contents">
            <dt className="break-all text-muted-foreground" title={p.value}>
              {p.value === rows[i - 1]?.p.value ? "" : p.value.split(/[#/:]/).pop()}
            </dt>
            <dd className="break-all">
              <Value term={o} />
            </dd>
          </div>
        ))}
      </dl>
      {rows.length === LIMIT && (
        <p className="mt-4 text-sm text-muted-foreground">
          Only {LIMIT} values are shown.
        </p>
      )}
    </section>
  );
}

function Value({ term }: { term: Term }) {
  const href = term.type === "uri" ? resourceHref(term.value) : null;
  if (!href) return <>{term.value}</>;
  return (
    <a href={href} className="text-primary hover:underline">
      {term.value}
    </a>
  );
}
