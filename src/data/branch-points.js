import branchCoords from "./branch-coords.json";

/**
 * Every branch of a restaurant that has a real, known pin. One entry per
 * branch, each with its own coordinates and its own Directions link. A branch
 * with no known coordinates is left out (never a made-up pin), and so is a
 * place pinned only to its area centre.
 *
 * Where each pin comes from, best first: branch-coords.json (which holds the
 * pins confirmed against OpenStreetMap), then the branch's own Google
 * location, then the restaurant's own pin when it has a single place.
 */
const finite = (value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value));
const same = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

export function isSingleLocation(restaurant) {
  const count = (restaurant.branches || []).length;
  return count <= 1 && !(restaurant.locations && restaurant.locations.length > 1);
}

export function branchPoints(restaurant) {
  const single = isSingleLocation(restaurant);
  const names = (restaurant.branches || []).length ? restaurant.branches : [restaurant.area].filter(Boolean);
  const points = [];
  const seen = new Set();
  for (const name of names.length ? names : [null]) {
    const fromFile = name ? branchCoords[`${restaurant.id}|${name}`] : null;
    const location = name ? (restaurant.locations || []).find((entry) => same(entry.name, name)) : null;
    let lat = null;
    let lng = null;
    if (fromFile && finite(fromFile.lat) && finite(fromFile.lng)) {
      lat = Number(fromFile.lat);
      lng = Number(fromFile.lng);
    } else if (location && finite(location.lat) && finite(location.lng)) {
      lat = Number(location.lat);
      lng = Number(location.lng);
    } else if (single && restaurant.coordSource !== "area" && finite(restaurant.lat) && finite(restaurant.lng)) {
      lat = Number(restaurant.lat);
      lng = Number(restaurant.lng);
    }
    if (lat === null) continue;
    const key = `${restaurant.id}|${lat.toFixed(4)},${lng.toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const placeId = location?.placeId || (single ? restaurant.mapsPlaceId : "") || "";
    points.push({
      key,
      label: single ? null : name,
      name: name || "",
      lat,
      lng,
      address: location?.address || (single ? restaurant.shortAddress || restaurant.address || "" : ""),
      placeId,
    });
  }
  return points;
}

/**
 * Free Google Maps directions to ONE branch (no key). The Google place
 * listing is used when this branch has its own place ID; a place ID that
 * belongs to a different branch is never reused. Otherwise the exact pin.
 */
export function branchDirectionsUrl(restaurant, point) {
  if (point.placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(restaurant.name)}&query_place_id=${encodeURIComponent(point.placeId)}`;
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${point.lat},${point.lng}`;
}
