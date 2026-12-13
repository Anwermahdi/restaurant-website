// Free location check against OpenStreetMap (no Google, no key, no card).
//
//   node scripts/osm-locations.mjs --download   one Overpass query for every food
//                                               place in Bahrain -> reports/osm-bahrain-food.json
//   node scripts/osm-locations.mjs              match our restaurants and branches to that
//                                               file and write reports/location-audit.md
//   node scripts/osm-locations.mjs --apply      also write the clear matches to
//                                               src/data/osm-locations.js and
//                                               src/data/branch-coords.json
//
// A match counts only when the NAME (English or Arabic) or the BRAND is the same
// after dropping words like "restaurant" and "cafe", AND the place is in or next
// to that branch's area. Nothing is guessed and the nearest place with a similar
// name is never taken. Everything else is NOT FOUND.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OSM_FILE = path.join(ROOT, "reports", "osm-bahrain-food.json");
const args = new Set(process.argv.slice(2));
const TODAY = new Date().toISOString().slice(0, 10);

if (args.has("--download")) {
  const query = `[out:json][timeout:180];
area["ISO3166-1"="BH"][admin_level=2]->.bh;
nwr["amenity"~"^(restaurant|fast_food|cafe)$"](area.bh);
out center tags;`;
  const res = await fetch("https://overpass-api.de/api/interpreter", {
    method: "POST",
    headers: {
      "User-Agent": "FoodFind-location-audit/1.0 (+https://github.com/Anwermahdi/restaurant-website)",
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "data=" + encodeURIComponent(query),
  });
  if (!res.ok) throw new Error(`Overpass answered ${res.status}`);
  fs.mkdirSync(path.dirname(OSM_FILE), { recursive: true });
  fs.writeFileSync(OSM_FILE, await res.text());
  console.log("saved", OSM_FILE);
  process.exit(0);
}

const { restaurants, AREA_COORDS_EXPORT: AREA_COORDS } = await import("../src/data/restaurants.js");
const branchCoords = JSON.parse(fs.readFileSync(path.join(ROOT, "src/data/branch-coords.json"), "utf8"));
const osm = JSON.parse(fs.readFileSync(OSM_FILE, "utf8")).elements
  .map((e) => ({ id: `${e.type}/${e.id}`, lat: e.lat ?? e.center?.lat, lng: e.lon ?? e.center?.lon, tags: e.tags || {} }))
  .filter((e) => Number.isFinite(e.lat) && Number.isFinite(e.lng));

// ---------- names ----------
const GENERIC = new Set(["restaurant", "restaurants", "resturant", "restaurante", "cafe", "cafeteria", "grill", "grills", "bahrain", "bh", "wll", "w", "l", "the", "and", "kitchen"]);
function tokens(text) {
  return String(text || "")
    .normalize("NFKD")
    .replace(/[̀-ًͯ-ٰٟ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’`]/g, "")
    .replace(/[^a-z0-9؀-ۿ]+/g, " ")
    .split(" ")
    .filter((t) => t && !GENERIC.has(t));
}
const compact = (text) => tokens(text).join("");
const hasLetters = (s) => s.length >= 3;

function ourNames(r) {
  const out = new Set();
  const add = (v) => {
    const c = compact(v);
    if (hasLetters(c)) out.add(c);
  };
  add(r.name);
  add(r.googleName);
  add(String(r.name || "").replace(/\(.*?\)/g, ""));
  add(r.nameAr);
  return out;
}
const OSM_NAME_KEYS = ["name", "name:en", "name:ar", "brand", "brand:en", "brand:ar", "official_name", "alt_name", "short_name"];
const AREA_TOKENS = Object.keys(AREA_COORDS).map((a) => tokens(a)).filter((t) => t.length);
/** "Tren Tren Riffa Restaurant & Grill" is also "Tren Tren": a branch's own area word is not part of the name. */
function withoutArea(list) {
  const found = [];
  for (const area of AREA_TOKENS) {
    for (let i = 0; i + area.length <= list.length; i++) {
      if (area.every((t, k) => list[i + k] === t)) {
        const rest = [...list.slice(0, i), ...list.slice(i + area.length)];
        if (rest.length) found.push(rest.join(""));
      }
    }
  }
  return found;
}
function osmNames(e) {
  const out = new Set();
  for (const key of OSM_NAME_KEYS) {
    for (const part of String(e.tags[key] || "").split(";")) {
      const c = compact(part);
      if (hasLetters(c)) out.add(c);
      for (const stripped of withoutArea(tokens(part))) if (hasLetters(stripped)) out.add(stripped);
    }
  }
  return out;
}
osm.forEach((e) => { e.names = osmNames(e); });

// ---------- places ----------
const rad = (d) => (d * Math.PI) / 180;
function metres(a, b) {
  const R = 6371000;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
const AREA_KM = 3.5; // "in or next to the area"
const areaText = (e) => ["addr:suburb", "addr:city", "addr:place", "addr:district", "addr:neighbourhood", "addr:full"].map((k) => tokens(e.tags[k]).join(" ")).join(" | ");
function areaCentre(name) {
  const c = AREA_COORDS[name];
  return c ? { lat: c[0], lng: c[1] } : null;
}

/** Our units: one per branch (or the restaurant itself when it has one place). */
function unitsOf(r) {
  const branches = (r.branches && r.branches.length ? r.branches : [r.area]).filter(Boolean);
  const loc = (name) => (r.locations || []).find((l) => tokens(l.name).join("") === tokens(name).join(""));
  return branches.map((branch) => {
    const key = `${r.id}|${branch}`;
    const fromJson = branchCoords[key];
    const fromLoc = loc(branch);
    let pin = null;
    if (fromJson) pin = { lat: fromJson.lat, lng: fromJson.lng, from: "branch-coords" };
    else if (fromLoc && Number.isFinite(Number(fromLoc.lat))) pin = { lat: Number(fromLoc.lat), lng: Number(fromLoc.lng), from: "google location" };
    else if (branches.length === 1 && r.coordSource !== "area" && Number.isFinite(Number(r.lat))) pin = { lat: Number(r.lat), lng: Number(r.lng), from: r.coordSource };
    return { restaurant: r, branch, key, pin, centre: areaCentre(branch) || areaCentre(r.area) };
  });
}

const rows = [];
for (const r of restaurants) {
  const mine = ourNames(r);
  const units = unitsOf(r);
  const candidates = osm.filter((e) => [...e.names].some((n) => mine.has(n)));
  const pairs = [];
  units.forEach((u, ui) => {
    for (const e of candidates) {
      const nearArea = u.centre && metres(u.centre, e) <= AREA_KM * 1000;
      const nearPin = u.pin && metres(u.pin, e) <= 400;
      const inText = areaText(e).includes(tokens(u.branch).join(" ")) && tokens(u.branch).length > 0;
      if (!(nearArea || nearPin || inText)) continue;
      const ref = u.pin || u.centre;
      pairs.push({ ui, e, d: ref ? metres(ref, e) : 0 });
    }
  });
  pairs.sort((a, b) => a.d - b.d);
  const takenUnit = new Set();
  const takenOsm = new Set();
  const match = new Map();
  for (const p of pairs) {
    if (takenUnit.has(p.ui) || takenOsm.has(p.e.id)) continue;
    takenUnit.add(p.ui);
    takenOsm.add(p.e.id);
    match.set(p.ui, p.e);
  }
  units.forEach((u, ui) => {
    const e = match.get(ui);
    const row = { id: r.id, name: r.name, branch: u.branch, ours: u.pin, oursFrom: u.pin?.from || "", area: u.branch };
    if (!e) {
      row.status = "NOT FOUND";
    } else {
      row.osm = { id: e.id, lat: e.lat, lng: e.lng, name: e.tags.name || e.tags["name:en"] || e.tags.brand || "", addr: [e.tags["addr:street"], e.tags["addr:suburb"] || e.tags["addr:city"]].filter(Boolean).join(", ") };
      if (!u.pin || (r.coordSource === "area" && units.length === 1)) row.status = "FOUND";
      else {
        row.distance = Math.round(metres(u.pin, e));
        row.status = row.distance < 150 ? "OK" : "MOVED";
      }
    }
    rows.push(row);
  });
}

// ---------- report ----------
const mapLink = (r, b) => `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${r} ${b}`).replace(/%20/g, "+")}+Bahrain`;
const count = (s) => rows.filter((r) => r.status === s).length;
const lines = [];
const L = (s = "") => lines.push(s);
L("# Location audit (OpenStreetMap, free)");
L();
L(`Run on ${TODAY}. OSM data: ${osm.length} food places in Bahrain (one Overpass query, saved in reports/osm-bahrain-food.json).`);
L(`Units checked: ${rows.length} (every branch, or the restaurant when it has one place) for ${restaurants.length} restaurants.`);
L(`OK ${count("OK")} | MOVED ${count("MOVED")} | FOUND ${count("FOUND")} | NOT FOUND ${count("NOT FOUND")}`);
L();
L("A match needs the same name (English or Arabic) or brand, and the place in or next to the branch's area (within 3.5 km of the area centre or 400 m of our pin). Nothing is guessed. NOT FOUND means OSM has no clear match, which is common for small shops; check the link by eye.");
L();
L("## NOT FOUND");
L("| Restaurant | Branch | Our pin | Check on Google Maps |");
L("|---|---|---|---|");
for (const r of rows.filter((x) => x.status === "NOT FOUND")) L(`| ${r.name} | ${r.branch} | ${r.ours ? `${r.ours.lat.toFixed(5)}, ${r.ours.lng.toFixed(5)} (${r.oursFrom})` : "none"} | [search](${mapLink(r.name, r.branch)}) |`);
L();
L("## MOVED (more than 150 m from our pin)");
L("| Restaurant | Branch | Our pin | OSM pin | Distance (m) | OSM name | Check |");
L("|---|---|---|---|---|---|---|");
for (const r of rows.filter((x) => x.status === "MOVED").sort((a, b) => b.distance - a.distance)) L(`| ${r.name} | ${r.branch} | ${r.ours.lat.toFixed(5)}, ${r.ours.lng.toFixed(5)} | ${r.osm.lat.toFixed(5)}, ${r.osm.lng.toFixed(5)} | ${r.distance} | ${r.osm.name} | [search](${mapLink(r.name, r.branch)}) |`);
L();
L("## FOUND (we had no exact pin)");
L("| Restaurant | Branch | OSM pin | OSM name | OSM address |");
L("|---|---|---|---|---|");
for (const r of rows.filter((x) => x.status === "FOUND")) L(`| ${r.name} | ${r.branch} | ${r.osm.lat.toFixed(5)}, ${r.osm.lng.toFixed(5)} | ${r.osm.name} | ${r.osm.addr} |`);
L();
L("## OK (within 150 m)");
L("| Restaurant | Branch | Distance (m) | OSM name |");
L("|---|---|---|---|");
for (const r of rows.filter((x) => x.status === "OK")) L(`| ${r.name} | ${r.branch} | ${r.distance} | ${r.osm.name} |`);
fs.writeFileSync(path.join(ROOT, "reports", "location-audit.md"), lines.join("\n") + "\n");
fs.writeFileSync(path.join(ROOT, "reports", "osm-match.json"), JSON.stringify(rows, null, 1));
console.log(`OK ${count("OK")} | MOVED ${count("MOVED")} | FOUND ${count("FOUND")} | NOT FOUND ${count("NOT FOUND")} | units ${rows.length}`);

// ---------- apply ----------
if (args.has("--apply")) {
  const matched = rows.filter((r) => r.osm);
  const out = {};
  const nextBranch = { ...branchCoords };
  for (const r of matched) {
    const rec = (out[r.id] ||= { source: "osm", lastChecked: TODAY, branches: {} });
    rec.branches[r.branch] = { lat: +r.osm.lat.toFixed(7), lng: +r.osm.lng.toFixed(7), osm: r.osm.id };
    nextBranch[`${r.id}|${r.branch}`] = { lat: +r.osm.lat.toFixed(7), lng: +r.osm.lng.toFixed(7) };
  }
  fs.writeFileSync(
    path.join(ROOT, "src/data/osm-locations.js"),
    `// Written by scripts/osm-locations.mjs: pins confirmed against OpenStreetMap (a clear\n// name or brand match in or next to the branch's area). Do not edit by hand.\nexport const OSM_LOCATIONS = ${JSON.stringify(out, null, 2)};\n`
  );
  fs.writeFileSync(path.join(ROOT, "src/data/branch-coords.json"), JSON.stringify(nextBranch, null, 2) + "\n");
  console.log(`applied ${matched.length} matched branches for ${Object.keys(out).length} restaurants`);
}
