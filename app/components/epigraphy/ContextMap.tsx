"use client";

import { useMemo } from "react";
import { CircleMarker, MapContainer, TileLayer, Tooltip } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { ContextMention } from "@/app/lib/epigraphy/contexts";

type Point = { lat: number; lon: number };
type Props = {
  mentions: ContextMention[];
  // The city the office belongs to.
  city?: Point & { name: string };
};

/** Where the inscriptions were found, and the city their office belongs to. */
export default function ContextMap({ mentions, city }: Props) {
  const findspots = useMemo(() => {
    const spots = new Map<string, Point & { name: string; ids: Set<string> }>();
    for (const { id, place, lat, lon } of mentions) {
      if (lat == null || lon == null) continue;
      const key = `${lat},${lon}`;
      if (!spots.has(key)) spots.set(key, { lat, lon, name: place ?? "Unknown", ids: new Set() });
      spots.get(key)!.ids.add(id);
    }
    return [...spots.values()];
  }, [mentions]);
  const points = city ? [...findspots, city] : findspots;
  if (points.length === 0) return null;
  const lats = points.map((p) => p.lat);
  const lons = points.map((p) => p.lon);

  return (
    <MapContainer
      bounds={[
        [Math.min(...lats), Math.min(...lons)],
        [Math.max(...lats), Math.max(...lons)],
      ]}
      boundsOptions={{ padding: [40, 40], maxZoom: 8 }}
      scrollWheelZoom={false}
      className="isolate h-80 w-full rounded border border-border"
    >
      <TileLayer
        attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
        url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
      />
      {/* A ring, so that a findspot in the city itself shows inside it. */}
      {city && (
        <CircleMarker
          center={[city.lat, city.lon]}
          radius={16}
          pathOptions={{ color: "#b91c1c", weight: 3, fillOpacity: 0.05 }}
        >
          <Tooltip>{city.name}, the city of the office</Tooltip>
        </CircleMarker>
      )}
      {findspots.map((s) => (
        <CircleMarker
          key={`${s.lat},${s.lon}`}
          center={[s.lat, s.lon]}
          radius={Math.min(7 + 2 * Math.log2(s.ids.size), 16)}
          pathOptions={{ color: "#fff", weight: 2, fillColor: "#1d4ed8", fillOpacity: 0.9 }}
        >
          <Tooltip>
            {s.name}: {s.ids.size} {s.ids.size === 1 ? "inscription" : "inscriptions"}
          </Tooltip>
        </CircleMarker>
      ))}
    </MapContainer>
  );
}
