import { env, mapboxConfigured } from "@/lib/env";

export type GeocodeResult = {
  lat: number;
  lng: number;
} | null;

// Approximate centre of Ireland — used to bias geocoding results.
const IE_PROXIMITY = "-7.9,53.4";

/**
 * Geocode an address/eircode to lat/lng using the Mapbox Geocoding API,
 * biased to Ireland (country=IE). Never asks the LLM for coordinates.
 * Returns null (rather than throwing) if geocoding isn't possible, so the
 * caller can still create the job and let the user drop the pin manually.
 */
export async function geocode(
  addressText: string | null,
  eircode: string | null,
): Promise<GeocodeResult> {
  if (!mapboxConfigured()) return null;

  // Prefer eircode + address together; fall back to whichever we have.
  const query = [eircode, addressText].filter(Boolean).join(" ").trim();
  if (!query) return null;

  const url =
    `https://api.mapbox.com/geocoding/v5/mapbox.places/` +
    `${encodeURIComponent(query)}.json` +
    `?country=IE&limit=1&proximity=${IE_PROXIMITY}` +
    `&access_token=${encodeURIComponent(env.mapboxToken)}`;

  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    const data = (await res.json()) as {
      features?: { center?: [number, number] }[];
    };
    const center = data.features?.[0]?.center;
    if (!center) return null;
    const [lng, lat] = center;
    if (typeof lat !== "number" || typeof lng !== "number") return null;
    return { lat, lng };
  } catch {
    return null;
  }
}
