"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import type { ReactNode } from "react";
import {
  contextTitle,
  describeTime,
  type ContextMention,
  type EntityContext,
} from "@/app/lib/epigraphy/contexts";
import { RESOURCE_BASE } from "@/app/lib/epigraphy/namespace";
import { inscriptionPath } from "@/app/lib/epigraphy/resource-links";

const ContextMap = dynamic(() => import("./ContextMap"), { ssr: false });

/** One office in one city, or one period of an emperor, and who mentions it. */
export default function ContextView({ context }: { context: EntityContext }) {
  const mentions = context.mentions ?? [];
  const inscriptions = new Set(mentions.map((m) => m.id)).size;
  const findspots = new Set(mentions.flatMap((m) => m.place ?? [])).size;
  const place = context.kind === "office" ? context.place : undefined;
  const city =
    place?.lat != null && place.lon != null
      ? { name: place.name, lat: place.lat, lon: place.lon }
      : undefined;

  return (
    <main className="mx-auto min-h-screen max-w-4xl bg-card px-6 py-8 text-foreground">
      <Link href="/" className="font-display text-3xl text-primary">
        EpigrAtlas
      </Link>
      <p className="mt-6 text-sm text-muted-foreground">
        {place ? `Office in a ${place.type}` : "Emperor in a certain period"}
      </p>
      <h1 className="text-2xl font-semibold">{contextTitle(context)}</h1>

      <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-6 gap-y-1 text-sm">
        {context.kind === "office" ? (
          <>
            <Field label="Office">{context.office}</Field>
            <Field label={context.place.type === "city" ? "City" : "Province"}>
              {context.place.name}
              {context.place.pleiades && (
                <a
                  href={context.place.pleiades}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="ml-2 text-primary hover:underline"
                >
                  Pleiades
                </a>
              )}
            </Field>
            {context.cult && <Field label="Cult of">{context.cult}</Field>}
            <Field label="Period">Not determined</Field>
          </>
        ) : (
          <>
            <Field label="Emperor">{context.person}</Field>
            <Field label="Title">{context.label}</Field>
            {describeTime(context.time).map(([label, value]) => (
              <Field key={label} label={label}>{value}</Field>
            ))}
            {context.next && (
              <Field label="Followed by">
                <Link href={`/${context.next.path}`} className="text-primary hover:underline">
                  {context.next.label}
                </Link>
              </Field>
            )}
            {context.time.note && <Field label="Note on the dates">{context.time.note}</Field>}
          </>
        )}
      </dl>

      <p className="mt-4 rounded bg-muted p-3 text-sm">
        {context.kind === "office"
          ? `Only inscriptions whose text says which ${context.place.type} the office belonged to are listed, so this is not every known holder. A researcher confirmed each link.`
          : "Inscriptions are linked automatically by the numbered titles in their text. Those that give no number, or whose number could not be assigned to this emperor, are missing."}
      </p>

      <h2 className="mt-8 font-semibold">
        {inscriptions === 0
          ? "No inscription is linked yet"
          : `Mentioned in ${count(inscriptions, "inscription")} from ${count(findspots, "findspot")}`}
      </h2>
      {mentions.length > 0 && (
        <>
          <div className="mt-3">
            <ContextMap mentions={mentions} city={city} />
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            Blue: findspots{city && `. Red ring: ${city.name}, the city of the office`}
          </p>
          <ul className="mt-4 divide-y divide-border border-y border-border text-sm">
            {mentions.map((m, i) => (
              <Mention key={i} mention={m} />
            ))}
          </ul>
        </>
      )}

      <p className="mt-8 break-all text-xs text-muted-foreground">
        This page describes an entity in context (hmke:EntityInContext):{" "}
        <span className="font-mono">{RESOURCE_BASE + context.path}</span>
      </p>
    </main>
  );
}

const count = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd>{children}</dd>
    </>
  );
}

function Mention({ mention: m }: { mention: ContextMention }) {
  const dated = m.datingFrom != null || m.datingTo != null;
  return (
    <li className="grid gap-x-4 py-2 sm:grid-cols-[9rem_1fr]">
      <Link href={inscriptionPath(m.id)} className="font-mono text-primary hover:underline">
        {m.id}
      </Link>
      <div>
        <div>{m.person}</div>
        {m.text && <div className="font-serif">{m.text}</div>}
        <div className="text-xs text-muted-foreground">
          {m.place ?? "Findspot unknown"}
          {dated &&
            `, AD ${m.datingFrom === m.datingTo ? m.datingTo : `${m.datingFrom ?? "?"} – ${m.datingTo ?? "?"}`}`}
        </div>
      </div>
    </li>
  );
}
