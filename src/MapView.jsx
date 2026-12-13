import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { branchDirectionsUrl, branchPoints } from "./data/branch-points.js";
import { LOCATE_ICON } from "./components/icons.jsx";
import { cardData } from "./components/cards/cardData.js";
import { DISH_GROUPS, addGreyTiles, colorOfCuisine, dotIcon, groupOfCuisine, signIcon } from "./components/map-shared.js";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster";
import "leaflet.markercluster/dist/MarkerCluster.css";

// Bahrain only: used when there is nothing to fit, so the map never opens
// zoomed out to the wider Gulf coastline.
const BAHRAIN_BOUNDS = [
  [25.78, 50.33],
  [26.35, 50.75],
];

// Small soft bubbles that only form when pins truly overlap.
function clusterIcon(cluster) {
  return L.divIcon({
    className: "map-cluster-wrap",
    html: `<span class="map-cluster">${cluster.getChildCount()}</span>`,
    iconSize: [36, 36],
    iconAnchor: [18, 18],
  });
}

/** Every real pin of a restaurant: one per branch with known coordinates. */
function pointsOf(restaurant) {
  return branchPoints(restaurant).map((point) => ({ ...point, restaurant }));
}

function CardPhoto({ restaurant }) {
  const data = useMemo(() => cardData(restaurant), [restaurant]);
  const options = useMemo(() => [data.photo?.src, ...data.fallbacks].filter(Boolean), [data]);
  const [tried, setTried] = useState(0);
  const src = options[tried];
  if (!src) return <span className="map-card-photo is-empty" aria-hidden="true">{restaurant.name.charAt(0)}</span>;
  return (
    <span className="map-card-photo">
      <img src={src} alt="" onError={() => setTried((n) => n + 1)} />
    </span>
  );
}

// Design preview: ?md=b (list beside the map) or ?md=c (signboard pins). Anything else is the current map.
const MAP_DESIGN = (() => {
  try {
    const v = new URLSearchParams(window.location.search).get("md");
    return v === "b" || v === "c" ? v : "a";
  } catch {
    return "a";
  }
})();

export default function MapView({ restaurants, onOpen, here = null, locating = false, onLocate }) {
  const ref = useRef(null);
  const wrapRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const onOpenRef = useRef(onOpen);
  const [group, setGroup] = useState("all");
  const [selected, setSelected] = useState(null);

  useEffect(() => {
    onOpenRef.current = onOpen;
  }, [onOpen]);

  // On phones the map fills the screen above the bottom tab bar, whatever
  // height that bar has on this device.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return undefined;
    const measure = () => {
      const bar = document.querySelector(".mobile-bottom");
      const height = bar && getComputedStyle(bar).display !== "none" ? bar.getBoundingClientRect().height : 0;
      wrap.style.setProperty("--tab-h", `${Math.round(height)}px`);
      mapRef.current?.invalidateSize();
    };
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // Every pin there is, and the real number of places in each dish group.
  const allPoints = useMemo(() => restaurants.flatMap(pointsOf), [restaurants]);
  const counts = useMemo(() => {
    const placed = new Set(allPoints.map((point) => point.restaurant.id));
    const byGroup = {};
    restaurants.forEach((r) => {
      if (!placed.has(r.id)) return;
      const id = groupOfCuisine(r.cuisine)?.id;
      if (id) byGroup[id] = (byGroup[id] || 0) + 1;
    });
    return { all: placed.size, ...byGroup };
  }, [restaurants, allPoints]);
  const activeGroup = group === "all" || counts[group] ? group : "all";
  const points = useMemo(
    () => (activeGroup === "all" ? allPoints : allPoints.filter((point) => groupOfCuisine(point.restaurant.cuisine)?.id === activeGroup)),
    [allPoints, activeGroup]
  );
  // A pin that is filtered away has no card.
  const current = useMemo(() => (selected && points.some((point) => point.key === selected.key) ? selected : null), [selected, points]);
  const pointsKey = useMemo(() => points.map((point) => point.key).join(";"), [points]);

  useEffect(() => {
    if (!ref.current || mapRef.current) return undefined;
    const map = L.map(ref.current, {
      scrollWheelZoom: true,
      zoomControl: false,
      maxZoom: 16,
    }).fitBounds(BAHRAIN_BOUNDS);
    addGreyTiles(map);
    map.on("click", () => setSelected(null));
    mapRef.current = map;
    // The container can still be mid-layout on first paint (e.g. web fonts
    // reflowing the page above it), so Leaflet's cached size is corrected
    // once more after that settles.
    window.requestAnimationFrame(() => map.invalidateSize());
    const markers = markersRef.current;
    return () => {
      map.remove();
      mapRef.current = null;
      markers.clear();
    };
  }, []);

  // The pins, grouped only where they truly overlap.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return undefined;
    const cluster = L.markerClusterGroup({
      iconCreateFunction: clusterIcon,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      maxClusterRadius: 22,
    });
    const markers = markersRef.current;
    markers.clear();
    points.forEach((point) => {
      const marker = L.marker([point.lat, point.lng], {
        icon: MAP_DESIGN === "c"
          ? signIcon({ color: colorOfCuisine(point.restaurant.cuisine), name: point.restaurant.name })
          : dotIcon({ color: colorOfCuisine(point.restaurant.cuisine) }),
        title: point.label ? `${point.restaurant.name} · ${point.label}` : point.restaurant.name,
      });
      marker.on("click", () => setSelected(point));
      markers.set(point.key, marker);
      cluster.addLayer(marker);
    });
    cluster.addTo(map);
    return () => {
      cluster.remove();
      markers.clear();
    };
  }, [points]);

  // Open fitted to the places being shown (not all of Bahrain).
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (points.length === 0) {
      map.fitBounds(BAHRAIN_BOUNDS);
      return;
    }
    const bounds = L.latLngBounds(points.map((point) => [point.lat, point.lng]));
    map.fitBounds(bounds, { paddingTopLeft: [36, 84], paddingBottomRight: [36, 40], maxZoom: 15, animate: false });
  }, [pointsKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // A chosen pin grows and carries its name; the one before goes back.
  const lastKeyRef = useRef(null);
  useEffect(() => {
    const markers = markersRef.current;
    const before = lastKeyRef.current && markers.get(lastKeyRef.current);
    if (before) {
      const old = before.options.restaurantPoint;
      if (old) before.setIcon(dotIcon({ color: colorOfCuisine(old.restaurant.cuisine) }));
      before.setZIndexOffset(0);
    }
    lastKeyRef.current = null;
    if (!current) return;
    const marker = markers.get(current.key);
    if (!marker) return;
    marker.options.restaurantPoint = current;
    marker.setIcon(dotIcon({ color: colorOfCuisine(current.restaurant.cuisine), name: current.label ? `${current.restaurant.name} · ${current.label}` : current.restaurant.name, selected: true }));
    marker.setZIndexOffset(1000);
    lastKeyRef.current = current.key;
    // Keep the pin clear of the chips and of the card.
    mapRef.current?.panInside([current.lat, current.lng], { paddingTopLeft: [24, 120], paddingBottomRight: [24, 200] });
  }, [current]);

  // "You are here": a dot at the visitor's position, and the map moves to
  // the restaurants around them. The position never leaves the browser.
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !here) return undefined;
    const you = L.marker([here.lat, here.lng], {
      icon: L.divIcon({ className: "map-you-wrap", html: '<span class="map-you"></span>', iconSize: [22, 22], iconAnchor: [11, 11] }),
      keyboard: false,
      title: "You are here",
      zIndexOffset: 1000,
    }).addTo(map);
    const still = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    map.setView([here.lat, here.lng], 14, { animate: !still });
    return () => you.remove();
  }, [here]);

  const chooseGroup = useCallback((id) => {
    setGroup(id);
    setSelected(null);
  }, []);

  const chips = [{ id: "all", name: "All", color: null }, ...DISH_GROUPS].filter((chip) => chip.id === "all" || counts[chip.id]);
  const r = current?.restaurant;
  const data = useMemo(() => (r ? cardData(r) : null), [r]);
  const cuisineLine = r ? [r.cuisine, current.label || data.area].filter(Boolean).join(" · ") : "";

  return (
    <div
      ref={wrapRef}
      className={`map-view-wrap map-md-${MAP_DESIGN}`}
      onKeyDown={(event) => {
        if (event.key === "Escape" && current) setSelected(null);
      }}
    >
      {MAP_DESIGN === "b" ? (
        <aside className="map-list" aria-label="Places on the map">
          <ul>
            {points.map((point) => (
              <li key={point.key}>
                <button
                  type="button"
                  className={`map-list-row${current?.key === point.key ? " is-on" : ""}`}
                  onClick={() => {
                    setSelected(point);
                    mapRef.current?.setView([point.lat, point.lng], Math.max(mapRef.current.getZoom(), 15));
                  }}
                >
                  <span className="map-list-dot" style={{ background: colorOfCuisine(point.restaurant.cuisine) }} aria-hidden="true" />
                  <span className="map-list-text">
                    <strong>{point.label ? `${point.restaurant.name} · ${point.label}` : point.restaurant.name}</strong>
                    <span>{[point.restaurant.cuisine, point.label ? null : point.restaurant.area].filter(Boolean).join(" · ")}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      ) : null}
      <div ref={ref} className="map-view" />

      <div className="map-chips" role="group" aria-label="Show on the map">
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            className={`map-chip${activeGroup === chip.id ? " is-on" : ""}`}
            aria-pressed={activeGroup === chip.id}
            onClick={() => chooseGroup(chip.id)}
          >
            {chip.color ? <span className="map-chip-dot" style={{ background: chip.color }} aria-hidden="true" /> : null}
            <span>{chip.name}</span>
            <span className="map-chip-count">{counts[chip.id]}</span>
          </button>
        ))}
      </div>

      <div className="map-controls">
        {onLocate ? (
          <button
            type="button"
            className="map-locate"
            // Once we know where they are, the button just brings the map back to them.
            onClick={() => (here ? mapRef.current?.setView([here.lat, here.lng], 14) : onLocate())}
            disabled={locating}
            aria-label={here ? "Show where I am again" : "Show where I am on the map"}
          >
            {LOCATE_ICON}
            <span>{locating ? "Finding you…" : "Near me"}</span>
          </button>
        ) : null}
        <div className="map-zoom">
          <button type="button" className="map-zoom-btn" onClick={() => mapRef.current?.zoomIn()} aria-label="Zoom in">+</button>
          <button type="button" className="map-zoom-btn" onClick={() => mapRef.current?.zoomOut()} aria-label="Zoom out">&minus;</button>
        </div>
      </div>

      {r ? (
        <section className="map-card" aria-label={`${r.name} on the map`} key={current.key}>
          <CardPhoto restaurant={r} />
          <div className="map-card-body">
            {cuisineLine ? <p className="map-card-kind">{cuisineLine}</p> : null}
            <h3 className="map-card-name">{current.label ? `${r.name} · ${current.label}` : r.name}</h3>
            {current.address ? <p className="map-card-branch">{current.address}</p> : null}
            {data.rating ? (
              <p className="map-card-rating">
                <span aria-hidden="true">★</span> <b>{data.rating}</b>
                {data.reviews ? ` · ${data.reviews} Google reviews` : ""}
              </p>
            ) : null}
            <div className="map-card-actions">
              <a className="map-card-btn is-primary" href={branchDirectionsUrl(r, current)} target="_blank" rel="noopener noreferrer">
                Directions
              </a>
              <button type="button" className="map-card-btn" onClick={() => onOpenRef.current?.(r.id)}>View</button>
            </div>
          </div>
          <button type="button" className="map-card-close" onClick={() => setSelected(null)} aria-label="Close">
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" focusable="false"><path d="M6 6l12 12M18 6L6 18" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" /></svg>
          </button>
        </section>
      ) : null}
    </div>
  );
}
