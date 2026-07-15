import { env, mapboxConfigured } from "@/lib/env";

export type GeocodeResult = {
  lat: number;
  lng: number;
} | null;

// Bias results toward the midlands (Birr) — that's where the work is, and it
// keeps ambiguous street names from snapping to Dublin/other big cities.
const PROXIMITY = "-7.913,53.093";

// Rough bounding box of the island of Ireland (lng/lat). Anything outside this
// is definitely a bad match, so we reject it and try the next strategy.
const IE_BBOX = { minLng: -10.9, minLat: 51.2, maxLng: -5.3, maxLat: 55.5 };

function inIreland(lng: number, lat: number): boolean {
  return (
    lng >= IE_BBOX.minLng &&
    lng <= IE_BBOX.maxLng &&
    lat >= IE_BBOX.minLat &&
    lat <= IE_BBOX.maxLat
  );
}

/** One Mapbox v6 forward-geocoding request. Returns null on any problem. */
async function forward(
  query: string,
  types?: string,
): Promise<GeocodeResult> {
  const q = query.trim();
  if (!q) return null;

  const params = new URLSearchParams({
    q,
    country: "ie",
    limit: "1",
    proximity: PROXIMITY,
    access_token: env.mapboxToken,
  });
  if (types) params.set("types", types);

  try {
    const res = await fetch(
      `https://api.mapbox.com/search/geocode/v6/forward?${params.toString()}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: { geometry?: { coordinates?: [number, number] } }[];
    };
    const coords = data.features?.[0]?.geometry?.coordinates;
    if (!coords) return null;
    const [lng, lat] = coords;
    if (typeof lat !== "number" || typeof lng !== "number") return null;
    if (!inIreland(lng, lat)) return null;
    return { lat, lng };
  } catch {
    return null;
  }
}

export type MatrixPoint = { id: string; lat: number; lng: number };

export type DriveTimeRow = {
  from: string;
  to: string;
  minutes: number | null;
};

// Mapbox Matrix API caps a single request at 25 coordinates.
const MATRIX_MAX_POINTS = 24; // + base = 25

/**
 * Pairwise driving times (in minutes) between base and each job location, and
 * between jobs, using the Mapbox Directions Matrix API. Returns null if Mapbox
 * isn't configured or the call fails, so the planner can still run (just
 * without drive-time clustering). Points beyond the API limit are dropped.
 */
export async function driveTimeMatrix(
  base: { lat: number; lng: number },
  points: MatrixPoint[],
): Promise<DriveTimeRow[] | null> {
  if (!mapboxConfigured()) return null;
  const pts = points.slice(0, MATRIX_MAX_POINTS);
  if (pts.length === 0) return null;

  const nodes = [{ id: "BASE", lat: base.lat, lng: base.lng }, ...pts];
  const coords = nodes.map((n) => `${n.lng},${n.lat}`).join(";");

  const params = new URLSearchParams({
    annotations: "duration",
    access_token: env.mapboxToken,
  });

  try {
    const res = await fetch(
      `https://api.mapbox.com/directions-matrix/v1/mapbox/driving/${coords}?${params.toString()}`,
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { durations?: (number | null)[][] };
    const durations = data.durations;
    if (!durations) return null;

    const rows: DriveTimeRow[] = [];
    for (let i = 0; i < nodes.length; i++) {
      for (let j = 0; j < nodes.length; j++) {
        if (i === j) continue;
        const secs = durations[i]?.[j];
        rows.push({
          from: nodes[i].id,
          to: nodes[j].id,
          minutes: typeof secs === "number" ? Math.round(secs / 60) : null,
        });
      }
    }
    return rows;
  } catch {
    return null;
  }
}

/** The Eircode routing key is the first 3 characters (e.g. "R42" of "R42 K2W8"). */
function routingKey(eircode: string): string | null {
  const key = eircode.replace(/\s+/g, "").slice(0, 3).toUpperCase();
  return /^[A-Z0-9]{3}$/.test(key) ? key : null;
}

/**
 * Geocode a job to lat/lng using Mapbox, tuned for Ireland. Order of attempts,
 * most precise first:
 *   1. the full Eircode
 *   2. the Eircode routing key (anchors to the right district/town)
 *   3. the free-text address
 * Every result must fall inside Ireland or it's discarded. Never asks the LLM
 * for coordinates. Returns null (rather than throwing) so the caller can still
 * create the job and let the user drop the pin by hand.
 */
export async function geocode(
  addressText: string | null,
  eircode: string | null,
): Promise<GeocodeResult> {
  if (!mapboxConfigured()) return null;

  if (eircode) {
    const full = await forward(eircode, "address,postcode");
    if (full) return full;

    const key = routingKey(eircode);
    if (key) {
      const byKey = await forward(key, "postcode,place,locality");
      if (byKey) return byKey;
    }
  }

  if (addressText) {
    const byAddr = await forward(addressText, "address,street,place,locality");
    if (byAddr) return byAddr;
    // Last resort: no type filter, let Mapbox do its best within Ireland.
    const loose = await forward(addressText);
    if (loose) return loose;
  }

  return null;
}
