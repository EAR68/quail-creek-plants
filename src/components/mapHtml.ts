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
    html, body, #map { margin: 0; height: 100%; background: #E7D3B0; }
    body { position: relative; }
    .maplibregl-ctrl-attrib { font-size: 14px !important; }
    .maplibregl-ctrl-top-right { top: 88px; right: 8px; }
    .maplibregl-ctrl-group { border-radius: 12px !important; overflow: hidden; }
    .maplibregl-ctrl-group button {
      width: 48px !important;
      height: 48px !important;
      font: 700 16px/48px sans-serif !important;
    }
    .pin-wrap { position: relative; width: 48px; height: 48px; }
    .pin-wrap.selected { width: 60px; height: 60px; }
    button.pin, button.cluster {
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
      line-height: 54px;
    }
    .pin-label {
      display: none;
      position: absolute;
      top: calc(100% + 4px);
      left: 50%;
      transform: translateX(-50%);
      background: #FFFFFF;
      color: #1F1A17;
      font: 600 16px/22px sans-serif;
      padding: 2px 8px;
      border-radius: 8px;
      max-width: 168px;
      text-align: center;
      white-space: normal;
      box-shadow: 0 1px 4px rgba(0,0,0,.2);
    }
    .pin-wrap.show-label .pin-label { display: block; }
  </style>
</head>
<body>
  <div id="map" role="region" aria-label="Map of plants"></div>
  <p style="position:absolute;left:8px;bottom:8px;margin:0;background:#FFF9F0;color:#1C140E;font:700 16px/1.3 sans-serif;padding:8px 10px;border-radius:8px;z-index:2;">© OpenStreetMap contributors, via OpenFreeMap</p>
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
      function clusterItems(items) {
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
            if (dx * dx + dy * dy < 72 * 72) {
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
      function keepLabelsOnScreen() {
        const mapRect = map.getContainer().getBoundingClientRect();
        const placed = [];
        document.querySelectorAll(".pin-wrap.show-label .pin-label").forEach(function (label) {
          label.style.maxWidth = Math.max(96, mapRect.width - 16) + "px";
          label.style.transform = "translateX(-50%)";
          const rect = label.getBoundingClientRect();
          let dx = 0;
          if (rect.right > mapRect.right - 8) dx -= rect.right - (mapRect.right - 8);
          if (rect.left + dx < mapRect.left + 8) dx += (mapRect.left + 8) - (rect.left + dx);
          label.style.transform = "translateX(calc(-50% + " + dx + "px))";
          const next = label.getBoundingClientRect();
          const selected = label.parentElement && label.parentElement.classList.contains("selected");
          const hits = placed.some(function (other) {
            return !(next.right < other.left || next.left > other.right || next.bottom < other.top || next.top > other.bottom);
          });
          if (hits && !selected) {
            label.parentElement.classList.remove("show-label");
          } else {
            placed.push(next);
          }
        });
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
      function addPin(pin, showLabel) {
        const wrap = document.createElement("div");
        wrap.className = "pin-wrap" + (pin.id === selectedId ? " selected" : "") + (showLabel ? " show-label" : "");
        wrap.setAttribute("data-pin", pin.id);
        const button = document.createElement("button");
        button.type = "button";
        button.className = "pin";
        button.textContent = pin.glyph || String(pin.number);
        button.setAttribute("aria-label", pin.name);
        button.addEventListener("click", function () {
          post({ type: "select", id: pin.id });
        });
        const label = document.createElement("div");
        label.className = "pin-label";
        label.textContent = pin.name;
        wrap.appendChild(button);
        wrap.appendChild(label);
        markerObjs.push(
          new maplibregl.Marker({ element: wrap, anchor: "center" })
            .setLngLat([pin.longitude, pin.latitude])
            .addTo(map)
        );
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
        button.addEventListener("click", function () {
          map.easeTo({ center: [lon, lat], zoom: Math.min(19, map.getZoom() + 2) });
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
        renderMarkers();
      };
      map.on("moveend", renderMarkers);
      let announced = false;
      function fit() {
        try {
          map.resize();
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, {
              padding: { top: 140, bottom: 120, left: 72, right: 72 },
              maxZoom: 17,
              duration: 0
            });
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
