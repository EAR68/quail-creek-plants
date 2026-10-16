import { clusterTapPlan } from "@/components/clusterTap";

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
 */
export function buildMapHtml(pins: readonly MapPinInput[]): string {
  const payload = JSON.stringify({ pins }).replace(/</g, "\\u003c");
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
    .maplibregl-marker, .pin-wrap {
      position: absolute !important;
      top: 0 !important;
      left: 0 !important;
      margin: 0;
      will-change: auto !important;
    }
    .pin-wrap { width: 48px; height: 48px; overflow: visible; }
    .pin-wrap.selected { width: 60px; height: 60px; z-index: 5; }
    button.pin, button.cluster {
      box-sizing: border-box;
      width: 48px;
      height: 48px;
      border-radius: 24px;
      border: 3px solid #FFFFFF;
      background: #2F5D3A;
      color: #FFFFFF;
      font: 700 20px/42px sans-serif;
      text-align: center;
      padding: 0;
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(0,0,0,.3);
    }
    button.cluster { background: #1E5A85; }
    .pin-wrap.selected button.pin {
      width: 60px;
      height: 60px;
      border-radius: 30px;
      background: #A3402A;
      border: 5px solid #FFFFFF;
      box-shadow: 0 0 0 5px #A3402A;
      line-height: 50px;
      font-size: 22px;
    }
    .pin-label {
      display: none;
      position: absolute;
      background: #FFFFFF;
      color: #1F1A17;
      font: 600 16px/22px sans-serif;
      padding: 2px 8px;
      border-radius: 8px;
      max-width: 168px;
      text-align: center;
      white-space: normal;
      overflow: hidden;
      box-shadow: 0 1px 4px rgba(0,0,0,.2);
    }
    .pin-wrap.show-label .pin-label {
      display: -webkit-box;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
      max-height: 48px;
    }
    .pin-label.pos-below { top: calc(100% + 6px); left: 50%; right: auto; bottom: auto; transform: translateX(-50%); }
    .pin-label.pos-above { top: auto; bottom: calc(100% + 6px); left: 50%; right: auto; transform: translateX(-50%); }
    .pin-label.pos-right { top: 50%; left: calc(100% + 8px); right: auto; bottom: auto; transform: translateY(-50%); }
    .pin-label.pos-left { top: 50%; left: auto; right: calc(100% + 8px); bottom: auto; transform: translateY(-50%); }
  </style>
</head>
<body>
  <div id="map" role="region" aria-label="Map of plants"></div>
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
      const map = new maplibregl.Map({
        container: "map",
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [-110.945, 31.893],
        zoom: 15,
        maxZoom: 19,
        attributionControl: true,
        fadeDuration: 0,
        preserveDrawingBuffer: true
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      const zoomIn = document.querySelector(".maplibregl-ctrl-zoom-in");
      const zoomOut = document.querySelector(".maplibregl-ctrl-zoom-out");
      if (zoomIn) zoomIn.textContent = "In";
      if (zoomOut) zoomOut.textContent = "Out";
      const bounds = new maplibregl.LngLatBounds();
      data.pins.forEach(function (pin) {
        bounds.extend([pin.longitude, pin.latitude]);
      });
      let markerObjs = [];
      let selectedId = null;
      const LABEL_ZOOM = 16;
      const STREET_ZOOM = 17;
      const CLUSTER_PX = 72;
      function clusterItems(items) {
        if (map.getZoom() >= STREET_ZOOM) {
          return items.map(function (item) { return [item]; });
        }
        const parent = items.map(function (_, index) { return index; });
        function find(index) {
          while (parent[index] !== index) {
            parent[index] = parent[parent[index]];
            index = parent[index];
          }
          return index;
        }
        items.forEach(function (item, index) {
          items.forEach(function (other, otherIndex) {
            if (otherIndex <= index) return;
            const dx = item.x - other.x;
            const dy = item.y - other.y;
            if (dx * dx + dy * dy < CLUSTER_PX * CLUSTER_PX) {
              parent[find(index)] = find(otherIndex);
            }
          });
        });
        const groups = {};
        items.forEach(function (item, index) {
          const key = String(find(index));
          if (!groups[key]) groups[key] = [];
          groups[key].push(item);
        });
        return Object.keys(groups).map(function (key) { return groups[key]; });
      }
      const clusterTapPlan = ${clusterTapPlan.toString()};
      window.__chrome = { statusBottom: 0, titleTop: 12, toolsTop: 84, toolsHeight: 104, zoomTop: 88, rightInset: 8 };
      window.setChrome = function (chrome) {
        if (!chrome) return;
        window.__chrome = chrome;
        const ctrl = document.querySelector(".maplibregl-ctrl-top-right");
        if (ctrl) {
          if (chrome.zoomTop != null) ctrl.style.top = chrome.zoomTop + "px";
          if (chrome.rightInset != null) ctrl.style.right = chrome.rightInset + "px";
        }
        requestAnimationFrame(keepLabelsOnScreen);
      };
      function bindPress(el, fn) {
        function run(event) {
          if (event && event.stopPropagation) event.stopPropagation();
          if (event && event.type !== "click" && event.preventDefault) event.preventDefault();
          const now = Date.now();
          if (el._pressedAt && now - el._pressedAt < 450) return;
          el._pressedAt = now;
          fn();
        }
        el.addEventListener("click", run);
        el.addEventListener("touchend", run, { passive: false });
        el.addEventListener("touchstart", function (event) { event.stopPropagation(); }, { passive: true });
      }
      function rectsOverlap(a, b, pad) {
        const gap = pad || 0;
        return !(a.right + gap <= b.left || a.left - gap >= b.right || a.bottom + gap <= b.top || a.top - gap >= b.bottom);
      }
      function controlObstacles(mapRect) {
        const obstacles = [];
        document.querySelectorAll(".maplibregl-ctrl-top-right, .maplibregl-ctrl-bottom-right, .maplibregl-ctrl-attrib, .map-credit").forEach(function (el) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) obstacles.push(rect);
        });
        const chrome = window.__chrome || {};
        const statusBottom = chrome.statusBottom || 0;
        const titleTop = chrome.titleTop || 12;
        const toolsTop = chrome.toolsTop || 84;
        const toolsHeight = chrome.toolsHeight || 104;
        if (statusBottom > 0) {
          obstacles.push({ left: mapRect.left, top: mapRect.top, right: mapRect.right, bottom: mapRect.top + statusBottom });
        }
        obstacles.push(
          { left: mapRect.left, top: mapRect.top + titleTop, right: mapRect.left + 160, bottom: mapRect.top + titleTop + 64 },
          { left: mapRect.right - 230, top: mapRect.top + titleTop, right: mapRect.right, bottom: mapRect.top + titleTop + 64 },
          { left: mapRect.left, top: mapRect.top + toolsTop, right: mapRect.left + 168, bottom: mapRect.top + toolsTop + toolsHeight },
          { left: mapRect.left, top: mapRect.bottom - 64, right: mapRect.right, bottom: mapRect.bottom }
        );
        return obstacles;
      }
      function labelFits(rect, mapRect, obstacles, pinButtons, placed) {
        const inside = rect.left >= mapRect.left + 4 && rect.right <= mapRect.right - 4 && rect.top >= mapRect.top + 4 && rect.bottom <= mapRect.bottom - 4 && rect.width > 8 && rect.height > 8;
        if (!inside) return false;
        if (obstacles.some(function (obstacle) { return rectsOverlap(rect, obstacle, 4); })) return false;
        if (pinButtons.some(function (pin) { return rectsOverlap(rect, pin, 3); })) return false;
        if (placed.some(function (other) { return rectsOverlap(rect, other, 2); })) return false;
        return true;
      }
      function keepLabelsOnScreen() {
        const mapRect = map.getContainer().getBoundingClientRect();
        const obstacles = controlObstacles(mapRect);
        const pinButtons = [];
        document.querySelectorAll(".pin-wrap button").forEach(function (button) {
          pinButtons.push(button.getBoundingClientRect());
        });
        const wraps = Array.prototype.slice.call(document.querySelectorAll(".pin-wrap.show-label"));
        wraps.sort(function (a, b) {
          return (b.classList.contains("selected") ? 1 : 0) - (a.classList.contains("selected") ? 1 : 0);
        });
        const placed = [];
        wraps.forEach(function (wrap) {
          const label = wrap.querySelector(".pin-label");
          if (!label) return;
          const selected = wrap.classList.contains("selected");
          const positions = selected ? ["right", "left", "below", "above"] : ["below", "above", "right", "left"];
          let chosen = "";
          let fallback = "";
          for (let i = 0; i < positions.length; i++) {
            label.className = "pin-label pos-" + positions[i];
            const rect = label.getBoundingClientRect();
            const missesControl = !obstacles.some(function (obstacle) { return rectsOverlap(rect, obstacle, 4); });
            const onScreen = rect.left >= mapRect.left + 4 && rect.right <= mapRect.right - 4 && rect.top >= mapRect.top + 4 && rect.bottom <= mapRect.bottom - 4;
            if (onScreen && missesControl && !fallback) fallback = positions[i];
            if (labelFits(rect, mapRect, obstacles, pinButtons, placed)) {
              chosen = positions[i];
              placed.push(rect);
              break;
            }
          }
          if (chosen) return;
          if (selected && fallback) {
            label.className = "pin-label pos-" + fallback;
            placed.push(label.getBoundingClientRect());
            return;
          }
          wrap.classList.remove("show-label");
          label.className = "pin-label";
        });
      }
      function spreadOverlaps(items) {
        const minGap = 64;
        const placed = items.map(function (item) {
          return { item: item, x: item.x, y: item.y };
        });
        for (let pass = 0; pass < 12; pass++) {
          for (let i = 0; i < placed.length; i++) {
            for (let j = i + 1; j < placed.length; j++) {
              let dx = placed[j].x - placed[i].x;
              let dy = placed[j].y - placed[i].y;
              const dist = Math.sqrt(dx * dx + dy * dy) || 0.01;
              if (dist >= minGap) continue;
              const push = (minGap - dist) / 2;
              dx /= dist;
              dy /= dist;
              placed[i].x -= dx * push;
              placed[i].y -= dy * push;
              placed[j].x += dx * push;
              placed[j].y += dy * push;
            }
          }
        }
        return placed;
      }
      function keepGroupOnScreen(placed) {
        const box = map.getContainer().getBoundingClientRect();
        const minX = 36;
        const maxX = box.width - 36;
        const minY = 120;
        const maxY = box.height - 130;
        let dx = 0;
        let dy = 0;
        placed.forEach(function (p) {
          if (p.x + dx < minX) dx = minX - p.x;
          if (p.y + dy < minY) dy = minY - p.y;
        });
        placed.forEach(function (p) {
          if (p.x + dx > maxX) dx = maxX - p.x;
          if (p.y + dy > maxY) dy = maxY - p.y;
        });
        placed.forEach(function (p) {
          p.x += dx;
          p.y += dy;
        });
        return placed;
      }
      function renderMarkers() {
        markerObjs.forEach(function (marker) { marker.remove(); });
        markerObjs = [];
        let projected = [];
        try {
          projected = data.pins.map(function (pin) {
            const point = map.project([pin.longitude, pin.latitude]);
            return { pin: pin, x: point.x, y: point.y };
          });
        } catch (err) {
          return;
        }
        const zoom = map.getZoom();
        if (zoom >= STREET_ZOOM) {
          keepGroupOnScreen(spreadOverlaps(projected)).forEach(function (placed) {
            addPin(
              placed.item.pin,
              placed.item.pin.id === selectedId || zoom >= LABEL_ZOOM,
              [placed.x - placed.item.x, placed.y - placed.item.y]
            );
          });
          requestAnimationFrame(keepLabelsOnScreen);
          return;
        }
        const loose = projected.filter(function (item) { return item.pin.id !== selectedId; });
        const chosen = projected.filter(function (item) { return item.pin.id === selectedId; });
        clusterItems(loose).forEach(function (group) {
          if (group.length === 1) {
            addPin(group[0].pin, zoom >= LABEL_ZOOM);
            return;
          }
          addCluster(group);
        });
        chosen.forEach(function (item) { addPin(item.pin, true); });
        requestAnimationFrame(keepLabelsOnScreen);
      }
      function addPin(pin, showLabel, offset) {
        const wrap = document.createElement("div");
        wrap.className = "pin-wrap" + (pin.id === selectedId ? " selected" : "") + (showLabel ? " show-label" : "");
        wrap.setAttribute("data-pin", pin.id);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pin";
        button.textContent = pin.glyph || String(pin.number);
        button.setAttribute("aria-label", pin.name);
        bindPress(button, function () {
          post({ type: "select", id: pin.id });
        });
        const label = document.createElement("div");
        label.className = "pin-label";
        label.textContent = pin.name;
        wrap.appendChild(button);
        wrap.appendChild(label);
        // MapLibre moves this with a CSS transform on each camera frame.
        // Setting left/top would change layout during the touch. On Android that
        // scrolls the map container, MapLibre snaps the scroll back, and the drag dies.
        const marker = new maplibregl.Marker({
          element: wrap,
          anchor: "center",
          offset: offset || [0, 0]
        })
          .setLngLat([pin.longitude, pin.latitude])
          .addTo(map);
        if (pin.id === selectedId) marker.getElement().style.zIndex = "5";
        markerObjs.push(marker);
      }
      function addCluster(group) {
        let lat = 0;
        let lon = 0;
        group.forEach(function (item) {
          lat += item.pin.latitude;
          lon += item.pin.longitude;
        });
        lat /= group.length;
        lon /= group.length;
        const wrap = document.createElement("div");
        wrap.className = "pin-wrap";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "cluster";
        button.textContent = String(group.length);
        button.setAttribute(
          "aria-label",
          group.length + " plants close together. " + group.map(function (item) { return item.pin.name; }).join(", ")
        );
        bindPress(button, function () {
          let closest = Infinity;
          let farthest = 0;
          for (let i = 0; i < group.length; i++) {
            for (let j = i + 1; j < group.length; j++) {
              const dx = group[i].x - group[j].x;
              const dy = group[i].y - group[j].y;
              const dist = Math.sqrt(dx * dx + dy * dy);
              if (dist < closest) closest = dist;
              if (dist > farthest) farthest = dist;
            }
          }
          const plan = clusterTapPlan({
            zoom: map.getZoom(),
            maxZoom: map.getMaxZoom(),
            streetZoom: STREET_ZOOM,
            closestPx: closest,
            farthestPx: farthest,
            clusterPx: CLUSTER_PX
          });
          if (!plan || plan.action === "list") {
            const ids = [];
            group.forEach(function (item) {
              if (ids.indexOf(item.pin.id) < 0) ids.push(item.pin.id);
            });
            post({ type: "cluster", ids: ids });
            return;
          }
          map.easeTo({
            center: [lon, lat],
            zoom: plan.zoom,
            padding: { top: 120, bottom: 180, left: 72, right: 72 }
          });
        });
        wrap.appendChild(button);
        markerObjs.push(
          new maplibregl.Marker({ element: wrap, anchor: "center" }).setLngLat([lon, lat]).addTo(map)
        );
      }
      window.setUserLocation = function (lat, lon) {
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        if (window.userMarker) window.userMarker.remove();
        const dot = document.createElement("div");
        dot.setAttribute("aria-label", "Your location");
        dot.style.cssText = "width:22px;height:22px;border-radius:11px;background:#1D4E89;border:3px solid #FFFFFF;box-shadow:0 0 0 2px #1D4E89";
        window.userMarker = new maplibregl.Marker({ element: dot })
          .setLngLat([lon, lat])
          .addTo(map);
        map.flyTo({ center: [lon, lat], zoom: Math.max(map.getZoom(), 16) });
      };
      window.setSelected = function (id) {
        selectedId = id;
        if (id) {
          let pin = null;
          data.pins.forEach(function (item) {
            if (!pin && item.id === id) pin = item;
          });
          if (pin) {
            const point = map.project([pin.longitude, pin.latitude]);
            const size = map.getContainer().getBoundingClientRect();
            const cramped = point.x < 150 || point.x > size.width - 150 || point.y < 130 || point.y > size.height - 150;
            if (cramped) map.easeTo({ center: [pin.longitude, pin.latitude], duration: 350 });
          }
        }
        renderMarkers();
      };
      map.on("error", function (event) {
        const err = event && event.error;
        report(err && err.message ? err.message : "map error");
      });
      map.on("moveend", renderMarkers);
      map.on("zoomend", renderMarkers);
      let announced = false;
      let didFit = false;
      function fit() {
        if (didFit) return;
        try {
          map.resize();
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, {
              padding: { top: 140, bottom: 120, left: 72, right: 72 },
              maxZoom: 17,
              duration: 0
            });
            didFit = true;
          }
        } catch (err) {
          /* The style can still be loading. The next attempt fits the pins. */
        }
      }
      function announce() {
        fit();
        renderMarkers();
        if (!announced) {
          announced = true;
          post({ type: "ready" });
        }
      }
      map.on("style.load", fit);
      map.on("load", announce);
      setTimeout(announce, 800);
    }
  </script>
</body>
</html>`;
}
