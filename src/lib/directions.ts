// Client-safe wrapper around the Mapbox Directions API. Used on the Map to
// draw the actual driving route for a chosen day (base → each stop → base).
//
// This runs in the browser with the public NEXT_PUBLIC_MAPBOX_TOKEN, so the
// token is passed in rather than read from server env. Returns null on any
// problem so the map can fall back to just showing pins.

export type LngLat = { lng: number; lat: number };

export type DayRoute = {
  /** Full route geometry as [lng, lat] pairs, for a GeoJSON LineString. */
  coordinates: [number, number][];
  distanceKm: number;
  durationMin: number;
};

// Directions "driving" profile allows up to 25 coordinates per request.
const MAX_COORDS = 25;

export async function fetchDayRoute(
  token: string,
  stops: LngLat[],
): Promise<DayRoute | null> {
  if (!token || stops.length < 2) return null;

  const pts = stops.slice(0, MAX_COORDS);
  const coords = pts.map((s) => `${s.lng},${s.lat}`).join(";");
  const params = new URLSearchParams({
    geometries: "geojson",
    overview: "full",
    access_token: token,
  });

  try {
    const res = await fetch(
      `https://api.mapbox.com/directions/v5/mapbox/driving/${coords}?${params.toString()}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      routes?: {
        distance?: number;
        duration?: number;
        geometry?: { type: "LineString"; coordinates: [number, number][] };
      }[];
    };
    const route = data.routes?.[0];
    const coordinates = route?.geometry?.coordinates;
    if (!coordinates?.length) return null;

    return {
      coordinates,
      distanceKm: Math.round((route?.distance ?? 0) / 100) / 10,
      durationMin: Math.round((route?.duration ?? 0) / 60),
    };
  } catch {
    return null;
  }
}
