import L from "leaflet";

/**
 * What the big map and the restaurant page's small map share: the grey
 * Esri tiles, the dish colours, and the dot pin.
 */

// Esri "World Light Gray Base". With a key (VITE_ESRI_API_KEY, an Esri key
// limited to this site's address) the keyed tile service is used instead.
const ESRI_KEY = import.meta.env.VITE_ESRI_API_KEY;
const TILE_PATH = "arcgis/rest/services/Canvas/World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}";
export const TILE_URL = ESRI_KEY
  ? `https://ibasemaps-api.arcgis.com/${TILE_PATH}?token=${encodeURIComponent(ESRI_KEY)}`
  : `https://server.arcgisonline.com/${TILE_PATH}`;
export const TILE_OPTIONS = {
  maxZoom: 16,
  maxNativeZoom: 16,
  attribution: "Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors",
};

/** A Leaflet map with the grey tiles and no stray controls. */
export function addGreyTiles(map) {
  map.attributionControl.setPrefix(false);
  return L.tileLayer(TILE_URL, TILE_OPTIONS).addTo(map);
}

// One colour per dish group. Cuisines outside every group get the grey.
export const DISH_GROUPS = [
  { id: "burgers", name: "Burgers", color: "#e8590c", cuisines: ["Burger"] },
  { id: "grills", name: "Grills", color: "#9c4f10", cuisines: ["Grill", "Malghom"] },
  { id: "pizza-pasta", name: "Pizza & pasta", color: "#c2255c", cuisines: ["Italian", "Pizza", "Pasta"] },
  { id: "chicken", name: "Chicken", color: "#d49b00", cuisines: ["Fried Chicken", "Broasted"] },
  { id: "shawarma", name: "Shawarma & sandwiches", color: "#2f9e44", cuisines: ["Shawarma", "Sandwiches"] },
  { id: "cafes", name: "Cafes", color: "#1c7ed6", cuisines: ["Cafe"] },
];
export const OTHER_COLOR = "#6b7280";

export function groupOfCuisine(cuisine) {
  return DISH_GROUPS.find((group) => group.cuisines.includes(cuisine)) || null;
}
export function colorOfCuisine(cuisine) {
  return groupOfCuisine(cuisine)?.color || OTHER_COLOR;
}

// Pins are HTML strings, so every value from the data is escaped first: a
// name with "<" or "&" in it must show as text, never markup.
const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

/**
 * The dot: 12px (20px with a glow when chosen), inside a 44px tap area.
 * A chosen pin also carries a black label with the restaurant's name.
 */
export function signIcon({ color, name, selected = false }) {
  return L.divIcon({
    className: "map-sign-wrap",
    html: `<span class="map-sign${selected ? " is-on" : ""}" style="--pin:${escapeHtml(color)}">${escapeHtml(name)}</span>`,
    iconSize: [0, 0],
  });
}

export function dotIcon({ color, name = "", selected = false }) {
  const label = selected && name ? `<span class="map-dot-label">${escapeHtml(name)}</span>` : "";
  return L.divIcon({
    className: "map-dot-wrap",
    html: `${label}<span class="map-dot${selected ? " is-on" : ""}" style="--pin:${escapeHtml(color)}"></span>`,
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

export function directionsUrl(lat, lng) {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}`;
}
