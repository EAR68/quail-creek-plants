import { mapAnnouncement } from "@/components/mapAnnouncement";
import { clusterTapPlan } from "@/components/clusterTap";
import { numericFilter } from "@/components/numericFilter";
import { pinIcons } from "@/components/pinIcons";
import { mapChrome, mapPadding } from "@/components/safeInset";

export type MapPinInput = {
  id: string;
  name: string;
  number: number;
  latitude: number;
  longitude: number;
  color: string;
  glyph?: string;
};

/**
 * MapLibre plus OpenFreeMap. No API key.
 * OpenFreeMap serves OpenStreetMap data and is free for apps.
 * The official openstreetmap.org tile server is not used.
 * Pins, clusters, the selected ring, and labels are drawn in the WebGL canvas.
 * DOM markers stay stuck on this Android WebView, and left/top writes cancel drags.
 */
export function buildMapHtml(pins: readonly MapPinInput[], options?: { label?: string }): string {
  const payload = JSON.stringify({ pins }).replace(/</g, "\\u003c");
  const label = escapeHtml(options?.label ?? mapAnnouncement(new Set(pins.map((pin) => pin.id)).size));
  const iconPayload = JSON.stringify(
    Object.fromEntries(Object.values(pinIcons).map((icon) => [icon.kind, icon.svg])),
  ).replace(/</g, "\\u003c");
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <link href="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.css" rel="stylesheet" />
  <style>
    html, body, #map { margin: 0; height: 100%; background: #E7D3B0; overflow: hidden; }
    body { position: relative; }
    .maplibregl-ctrl-attrib { font-size: 14px !important; }
    .maplibregl-ctrl-top-right { top: 88px; right: 8px; z-index: 3; }
    .maplibregl-ctrl-group { border-radius: 12px !important; overflow: hidden; }
    .maplibregl-ctrl-group button {
      width: 48px !important;
      height: 48px !important;
      font: 700 16px/48px sans-serif !important;
    }
  </style>
</head>
<body>
  <div id="map" role="region" aria-label="${label}"></div>
  <p class="map-credit" style="position:absolute;left:8px;bottom:8px;margin:0;background:#FFF9F0;color:#1C140E;font:700 16px/1.3 sans-serif;padding:8px 10px;border-radius:8px;z-index:2;">© OpenStreetMap contributors, via OpenFreeMap</p>
  <script src="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl-csp.js"></script>
  <script>
    const data = ${payload};
    function post(message) {
      const text = JSON.stringify(message);
      if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
      else if (window.parent) window.parent.postMessage(text, "*");
    }
    function fail(reason) {
      post({ type: "error", reason: String(reason || "map") });
    }
    let lastLog = "";
    function report(message) {
      const text = String(message || "").slice(0, 500);
      if (!text || text === lastLog) return;
      lastLog = text;
      window.__qcLog = text;
      post({ type: "log", level: "error", message: text });
    }
    window.addEventListener("error", function (event) {
      report((event && event.message) + " (" + (event.filename || "") + ":" + (event.lineno || 0) + ")");
    });
    window.addEventListener("unhandledrejection", function (event) {
      const reason = event && event.reason;
      report(reason && reason.message ? reason.message : reason);
    });
    const originalConsoleError = console.error;
    console.error = function () {
      try {
        const parts = [];
        for (let i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
        report(parts.join(" "));
      } catch (err) {
        /* Keep the original console working even if the bridge fails. */
      }
      return originalConsoleError.apply(console, arguments);
    };
    if (!window.maplibregl) {
      fail("library");
    } else {
      var workerBlob = new Blob(
        ["importScripts('https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl-csp-worker.js');"],
        { type: "text/javascript" }
      );
      maplibregl.setWorkerUrl(URL.createObjectURL(workerBlob));
      const numericFilter = ${numericFilter.toString()};
      fetch("https://tiles.openfreemap.org/styles/liberty").then(function (res) {
        if (!res.ok) throw new Error("map style");
        return res.json();
      }).then(function (style) {
        if (style.layers) {
          style.layers.forEach(function (layer) {
            if (layer.filter) layer.filter = numericFilter(layer.filter);
          });
        }
        boot(style);
      }).catch(function (err) {
        fail(err && err.message ? err.message : err);
      });
      function boot(style) {
      const map = new maplibregl.Map({
        container: "map",
        style: style,
        center: [-110.945, 31.893],
        zoom: 15,
        maxZoom: 19,
        attributionControl: true,
        fadeDuration: 0,
        preserveDrawingBuffer: true,
        canvasContextAttributes: { antialias: false, preserveDrawingBuffer: true }
      });
      window.__qcMap = map;
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      const zoomIn = document.querySelector(".maplibregl-ctrl-zoom-in");
      const zoomOut = document.querySelector(".maplibregl-ctrl-zoom-out");
      if (zoomIn) zoomIn.textContent = "In";
      if (zoomOut) zoomOut.textContent = "Out";
      const bounds = new maplibregl.LngLatBounds();
      data.pins.forEach(function (pin) {
        bounds.extend([pin.longitude, pin.latitude]);
      });
      let selectedId = null;
      const LABEL_ZOOM = 16;
      const STREET_ZOOM = 17;
      const MAX_ZOOM = 19;
      const CLUSTER_PX = 54;
      const clusterTapPlan = ${clusterTapPlan.toString()};
      const mapPadding = ${mapPadding.toString()};
      const LABEL_FONT = ["Noto Sans Bold"];
      const iconSvgs = ${iconPayload};
      window.__chrome = ${JSON.stringify(mapChrome(0))};
      function applyPadding(chrome) {
        const pad = mapPadding(chrome || window.__chrome || {});
        map.setPadding(pad);
        return pad;
      }
      window.setChrome = function (chrome) {
        if (!chrome) return;
        window.__chrome = chrome;
        const ctrl = document.querySelector(".maplibregl-ctrl-top-right");
        if (ctrl) {
          if (chrome.zoomTop != null) ctrl.style.top = chrome.zoomTop + "px";
          if (chrome.rightInset != null) ctrl.style.right = chrome.rightInset + "px";
        }
        applyPadding(chrome);
        didFit = false;
        fit();
      };
      function iconName(glyph) {
        const text = String(glyph || "");
        if (text.indexOf("🌵") !== -1) return "cactus";
        if (text.indexOf("🌼") !== -1 || text.indexOf("🌸") !== -1) return "flower";
        return "leaf";
      }
      function toFeature(pin) {
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [pin.longitude, pin.latitude] },
          properties: { id: pin.id, name: pin.name, icon: iconName(pin.glyph) }
        };
      }
      function emptyCollection() {
        return { type: "FeatureCollection", features: [] };
      }
      function drawFallback(kind) {
        const canvas = document.createElement("canvas");
        canvas.width = 64;
        canvas.height = 64;
        const g = canvas.getContext("2d");
        g.clearRect(0, 0, 64, 64);
        if (kind === "cactus") {
          g.fillStyle = "#5CDB3A";
          g.strokeStyle = "#145214";
          g.lineWidth = 3;
          g.fillRect(10, 26, 16, 14);
          g.strokeRect(10, 26, 16, 14);
          g.fillRect(38, 20, 16, 14);
          g.strokeRect(38, 20, 16, 14);
          g.fillRect(24, 14, 16, 42);
          g.strokeRect(24, 14, 16, 42);
          g.fillStyle = "#FF3B6A";
          g.beginPath();
          g.arc(32, 12, 5, 0, Math.PI * 2);
          g.fill();
        } else if (kind === "flower") {
          g.fillStyle = "#FFE14A";
          [[32, 14], [50, 30], [43, 50], [21, 50], [14, 30]].forEach(function (point) {
            g.beginPath();
            g.arc(point[0], point[1], 11, 0, Math.PI * 2);
            g.fill();
          });
          g.fillStyle = "#FF5A1F";
          g.beginPath();
          g.arc(32, 32, 8, 0, Math.PI * 2);
          g.fill();
        } else {
          g.fillStyle = "#B6F25A";
          g.beginPath();
          g.moveTo(32, 4);
          g.bezierCurveTo(54, 18, 60, 40, 32, 60);
          g.bezierCurveTo(4, 40, 10, 18, 32, 4);
          g.fill();
        }
        return g.getImageData(0, 0, 64, 64);
      }
      function loadIcon(kind) {
        return new Promise(function (resolve) {
          const svg = iconSvgs[kind];
          if (!svg) {
            resolve(drawFallback(kind));
            return;
          }
          const image = new Image();
          image.onload = function () {
            const canvas = document.createElement("canvas");
            canvas.width = 64;
            canvas.height = 64;
            const g = canvas.getContext("2d");
            g.clearRect(0, 0, 64, 64);
            g.drawImage(image, 0, 0, 64, 64);
            const pixels = g.getImageData(0, 0, 64, 64);
            const center = (32 * 64 + 32) * 4;
            if (pixels.data[center + 3] < 200) resolve(drawFallback(kind));
            else resolve(pixels);
          };
          image.onerror = function () {
            resolve(drawFallback(kind));
          };
          image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
        });
      }
      const iconBitmaps = {};
      let iconsReady = null;
      function prepareIcons() {
        if (!iconsReady) {
          iconsReady = Promise.all(["leaf", "cactus", "flower"].map(function (kind) {
            return loadIcon(kind).then(function (pixels) {
              iconBitmaps[kind] = pixels;
            });
          }));
        }
        return iconsReady;
      }
      function standInIcon(id) {
        const canvas = document.createElement("canvas");
        canvas.width = 24;
        canvas.height = 24;
        const g = canvas.getContext("2d");
        const name = String(id || "");
        g.lineWidth = 2;
        g.strokeStyle = "#1F1A17";
        if (name.indexOf("road") === 0) {
          g.fillStyle = "#FFFFFF";
          g.fillRect(3, 5, 18, 14);
          g.strokeRect(3, 5, 18, 14);
        } else if (name.indexOf("swim") !== -1) {
          g.fillStyle = "#7EC8E3";
          g.fillRect(3, 6, 18, 12);
          g.strokeRect(3, 6, 18, 12);
        } else if (name.indexOf("gate") !== -1) {
          g.fillStyle = "#C4B49A";
          g.fillRect(4, 8, 16, 10);
          g.strokeRect(4, 8, 16, 10);
          g.beginPath();
          g.moveTo(4, 8);
          g.lineTo(12, 3);
          g.lineTo(20, 8);
          g.stroke();
        } else {
          g.fillStyle = "#F4E7CF";
          g.beginPath();
          g.arc(12, 12, 7, 0, Math.PI * 2);
          g.fill();
          g.stroke();
        }
        return g.getImageData(0, 0, 24, 24);
      }
      map.on("styleimagemissing", function (event) {
        const id = event && event.id;
        if (!id || id === "leaf" || id === "cactus" || id === "flower" || map.hasImage(id)) return;
        try {
          map.addImage(id, standInIcon(id), { pixelRatio: 2 });
        } catch (err) {
          /* Another tile asked for the same sprite during this frame. */
        }
      });
      function labelLayout(overlap) {
        return {
          "text-field": ["get", "name"],
          "text-font": LABEL_FONT,
          "text-size": 16,
          "text-max-width": 9,
          "text-line-height": 1.15,
          "text-variable-anchor": ["top", "bottom", "left", "right", "top-left", "top-right", "bottom-left", "bottom-right"],
          "text-radial-offset": 1.35,
          "text-justify": "auto",
          "text-allow-overlap": overlap,
          "text-padding": 4
        };
      }
      const labelPaint = {
        "text-color": "#1F1A17",
        "text-halo-color": "#FFFFFF",
        "text-halo-width": 2
      };
      let installed = false;
      function install() {
        if (installed || !map.isStyleLoaded()) return;
        if (!iconBitmaps.leaf || !iconBitmaps.cactus || !iconBitmaps.flower) return;
        ["leaf", "cactus", "flower"].forEach(function (kind) {
          if (!map.hasImage(kind)) map.addImage(kind, iconBitmaps[kind], { pixelRatio: 2 });
        });
        map.addSource("plants", {
          type: "geojson",
          data: { type: "FeatureCollection", features: data.pins.map(toFeature) },
          cluster: true,
          clusterRadius: CLUSTER_PX,
          clusterMaxZoom: MAX_ZOOM,
          maxzoom: MAX_ZOOM + 1
        });
        map.addSource("selected", { type: "geojson", data: emptyCollection() });
        map.addSource("user", { type: "geojson", data: emptyCollection() });
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "plants",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": "#1E5A85",
            "circle-radius": 24,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#FFFFFF"
          }
        });
        map.addLayer({
          id: "cluster-count",
          type: "symbol",
          source: "plants",
          filter: ["has", "point_count"],
          layout: {
            "text-field": ["to-string", ["get", "point_count"]],
            "text-font": LABEL_FONT,
            "text-size": 20,
            "text-allow-overlap": true
          },
          paint: { "text-color": "#FFFFFF" }
        });
        map.addLayer({
          id: "pin-body",
          type: "circle",
          source: "plants",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": "#2F5D3A",
            "circle-radius": 24,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#FFFFFF"
          }
        });
        map.addLayer({
          id: "pin-icon",
          type: "symbol",
          source: "plants",
          filter: ["!", ["has", "point_count"]],
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 1,
            // Street labels are placed first. Overlap stays on so the leaf
            // or cactus is not dropped. Nearby plants cluster instead.
            "icon-allow-overlap": true,
            "icon-ignore-placement": true
          }
        });
        map.addLayer({
          id: "pin-label",
          type: "symbol",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["!", ["has", "point_count"]],
          layout: labelLayout(false),
          paint: labelPaint
        });
        map.addLayer({
          id: "user-dot",
          type: "circle",
          source: "user",
          paint: {
            "circle-radius": 8,
            "circle-color": "#1D4E89",
            "circle-stroke-width": 3,
            "circle-stroke-color": "#FFFFFF"
          }
        });
        map.addLayer({
          id: "selected-ring",
          type: "circle",
          source: "selected",
          paint: {
            "circle-radius": 36,
            "circle-color": "#A3402A"
          }
        });
        map.addLayer({
          id: "selected-body",
          type: "circle",
          source: "selected",
          paint: {
            "circle-radius": 30,
            "circle-color": "#A3402A",
            "circle-stroke-width": 5,
            "circle-stroke-color": "#FFFFFF"
          }
        });
        map.addLayer({
          id: "selected-icon",
          type: "symbol",
          source: "selected",
          layout: {
            "icon-image": ["get", "icon"],
            "icon-size": 1.25,
            "icon-allow-overlap": true
          }
        });
        map.addLayer({
          id: "selected-label",
          type: "symbol",
          source: "selected",
          layout: labelLayout(true),
          paint: labelPaint
        });
        installed = true;
        ["clusters", "cluster-count", "pin-body", "pin-icon", "pin-label", "selected-body", "selected-icon", "selected-label"].forEach(function (layer) {
          map.on("click", layer, function (event) {
            handleTap(event.point);
          });
          map.on("mouseenter", layer, function () {
            map.getCanvas().style.cursor = "pointer";
          });
          map.on("mouseleave", layer, function () {
            map.getCanvas().style.cursor = "";
          });
        });
      }
      function findPin(id) {
        let pin = null;
        data.pins.forEach(function (item) {
          if (!pin && item.id === id) pin = item;
        });
        return pin;
      }
      function showSelected(id) {
        selectedId = id || null;
        const source = map.getSource("selected");
        if (!source) return;
        const pin = selectedId ? findPin(selectedId) : null;
        source.setData(pin ? { type: "FeatureCollection", features: [toFeature(pin)] } : emptyCollection());
        const hide = ["!=", ["get", "id"], selectedId || ""];
        ["pin-body", "pin-icon", "pin-label"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          map.setFilter(layer, ["all", ["!", ["has", "point_count"]], hide]);
        });
      }
      function openCluster(feature) {
        const source = map.getSource("plants");
        const clusterId = feature.properties && feature.properties.cluster_id;
        if (!source || clusterId == null || !source.getClusterLeaves) return;
        source.getClusterLeaves(clusterId, 100, 0, function (err, leaves) {
          if (err || !leaves) {
            report(err && err.message ? err.message : "cluster");
            return;
          }
          const points = leaves.map(function (leaf) {
            const coords = leaf.geometry.coordinates;
            const projected = map.project(coords);
            return {
              id: leaf.properties && leaf.properties.id,
              x: projected.x,
              y: projected.y
            };
          });
          let closest = Infinity;
          let farthest = 0;
          for (let i = 0; i < points.length; i++) {
            for (let j = i + 1; j < points.length; j++) {
              const dx = points[i].x - points[j].x;
              const dy = points[i].y - points[j].y;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < closest) closest = dist;
              if (dist > farthest) farthest = dist;
            }
          }
          const plan = points.length < 2 ? { action: "list" } : clusterTapPlan({
            zoom: map.getZoom(),
            maxZoom: map.getMaxZoom(),
            streetZoom: STREET_ZOOM,
            closestPx: closest,
            farthestPx: farthest,
            clusterPx: CLUSTER_PX
          });
          if (!plan || plan.action === "list") {
            const ids = [];
            points.forEach(function (point) {
              if (point.id && ids.indexOf(point.id) < 0) ids.push(point.id);
            });
            post({ type: "cluster", ids: ids });
            return;
          }
          const center = feature.geometry && feature.geometry.coordinates;
          map.easeTo({
            center: center,
            zoom: plan.zoom,
            duration: 450
          });
        });
      }
      let lastTap = 0;
      let touchStart = null;
      function handleTap(point) {
        const now = Date.now();
        if (now - lastTap < 450) return;
        const clusters = map.queryRenderedFeatures(point, { layers: ["clusters", "cluster-count"] });
        if (clusters.length) {
          lastTap = now;
          openCluster(clusters[0]);
          return;
        }
        const pins = map.queryRenderedFeatures(point, {
          layers: ["pin-body", "pin-icon", "pin-label", "selected-body", "selected-icon", "selected-label"]
        });
        const ids = [];
        pins.forEach(function (feature) {
          const id = feature.properties && feature.properties.id;
          if (id && ids.indexOf(id) < 0) ids.push(id);
        });
        if (!ids.length) return;
        lastTap = now;
        if (ids.length > 1) post({ type: "cluster", ids: ids });
        else post({ type: "select", id: ids[0] });
      }
      map.on("touchstart", function (event) {
        touchStart = event.point ? { x: event.point.x, y: event.point.y } : null;
      });
      map.on("touchend", function (event) {
        if (!touchStart || !event.point) return;
        const dx = event.point.x - touchStart.x;
        const dy = event.point.y - touchStart.y;
        touchStart = null;
        if (dx * dx + dy * dy > 64) return;
        handleTap(event.point);
      });
      window.setUserLocation = function (lat, lon) {
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        const source = map.getSource("user");
        if (!source) return;
        source.setData({
          type: "FeatureCollection",
          features: [{
            type: "Feature",
            geometry: { type: "Point", coordinates: [lon, lat] },
            properties: {}
          }]
        });
        map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 16) });
      };
      window.setSelected = function (id, center) {
        showSelected(id);
        if (!id) return;
        const pin = findPin(id);
        if (!pin) return;
        if (center) {
          map.easeTo({
            center: [pin.longitude, pin.latitude],
            zoom: Math.max(map.getZoom(), STREET_ZOOM),
            duration: 450
          });
          return;
        }
        const point = map.project([pin.longitude, pin.latitude]);
        const size = map.getContainer().getBoundingClientRect();
        const pad = map.getPadding ? map.getPadding() : { top: 0, right: 0, bottom: 0, left: 0 };
        const cramped = point.x < pad.left + 48 || point.x > size.width - pad.right - 48 || point.y < pad.top + 48 || point.y > size.height - pad.bottom - 48;
        if (cramped) map.easeTo({ center: [pin.longitude, pin.latitude], duration: 350 });
      };
      map.on("error", function (event) {
        const err = event && event.error;
        report(err && err.message ? err.message : "map error");
      });
      let announced = false;
      let didFit = false;
      function fit() {
        if (didFit) return;
        try {
          map.resize();
          applyPadding(window.__chrome);
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, { maxZoom: 17, duration: 0 });
          }
          didFit = true;
        } catch (err) {
          /* The style can still be loading. The next attempt fits the pins. */
        }
      }
      function announce() {
        prepareIcons().then(function () {
          try { install(); } catch (err) { report(err && err.message ? err.message : err); }
          fit();
          if (!announced && map.getLayer("pin-body")) {
            announced = true;
            post({ type: "ready" });
          }
        }).catch(function (err) {
          report(err && err.message ? err.message : err);
        });
      }
      map.on("load", announce);
      setTimeout(announce, 800);
      }
    }
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}
