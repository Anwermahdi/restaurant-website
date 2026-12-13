import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { addGreyTiles, colorOfCuisine, dotIcon } from "./map-shared.js";

/**
 * A small, quiet map for the restaurant page.
 *
 * One real pin for every branch we know the position of (a single pin for a
 * place with one branch). The branch being looked at is drawn bigger. Scroll
 * zoom is off so the page keeps scrolling the way a page should.
 *
 * points: [{ key, label, lat, lng }]
 */
export default function DetailMap({ points, cuisine, activeKey = null, name = "" }) {
  const boxRef = useRef(null);
  const mapRef = useRef(null);
  const layerRef = useRef(null);
  const pointsKey = useMemo(() => points.map((point) => point.key).join(";"), [points]);

  useEffect(() => {
    const box = boxRef.current;
    if (!box) return undefined;
    const map = L.map(box, {
      zoomControl: false,
      scrollWheelZoom: false,
      attributionControl: true,
      keyboard: false,
      maxZoom: 16,
    }).setView([points[0].lat, points[0].lng], 15);
    addGreyTiles(map);
    layerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // The page animates in, so give the pane a beat before measuring it.
    const settle = window.setTimeout(() => map.invalidateSize(), 180);
    const onResize = () => map.invalidateSize();
    window.addEventListener("resize", onResize);
    return () => {
      window.clearTimeout(settle);
      window.removeEventListener("resize", onResize);
      map.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // The map is built once; the pins are drawn in the effect below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!map || !layer) return;
    layer.clearLayers();
    const color = colorOfCuisine(cuisine);
    points.forEach((point) => {
      const on = point.key === activeKey;
      const marker = L.marker([point.lat, point.lng], {
        icon: dotIcon({ color, selected: on && points.length > 1 }),
        keyboard: false,
        zIndexOffset: on ? 1000 : 0,
      });
      if (point.label) {
        marker.bindTooltip(`${name} · ${point.label}`, { direction: "top", offset: [0, -10], opacity: 1 });
      }
      layer.addLayer(marker);
    });
    map.invalidateSize();
    if (points.length === 1) {
      map.setView([points[0].lat, points[0].lng], map.getZoom() || 15, { animate: true });
    } else {
      map.fitBounds(L.latLngBounds(points.map((point) => [point.lat, point.lng])), { padding: [36, 36], maxZoom: 15, animate: false });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointsKey, activeKey, cuisine, name]);

  return (
    <div
      ref={boxRef}
      className="detail-map"
      role="img"
      aria-label={points.length > 1 ? `Map showing ${points.length} ${name ? `${name} ` : ""}branches` : `Map showing ${name || "the restaurant"}`}
    />
  );
}
