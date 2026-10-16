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
    .pin-wrap { display: flex; flex-direction: column; align-items: center; }
    button.pin {
      width: 48px;
      height: 48px;
      border-radius: 24px;
      border: 3px solid #FFFFFF;
      background: #2F5D3A;
      font-size: 22px;
      line-height: 42px;
      text-align: center;
      padding: 0;
      cursor: pointer;
      box-shadow: 0 2px 6px rgba(0,0,0,.3);
    }
    .pin-wrap.selected button.pin {
      width: 60px;
      height: 60px;
      border-radius: 30px;
      background: #A3402A;
      line-height: 54px;
    }
    .pin-label {
      margin-top: 4px;
      background: #FFFFFF;
      color: #1F1A17;
      font: 600 18px/24px sans-serif;
      padding: 2px 8px;
      border-radius: 8px;
      max-width: 160px;
      text-align: center;
    }
  </style>
</head>
<body>
  <div id="map" role="region" aria-label="Map of plants"></div>
  <p style="position:absolute;left:8px;bottom:8px;margin:0;background:#FFF9F0;color:#1C140E;font:700 16px/1.3 sans-serif;padding:8px 10px;border-radius:8px;z-index:2;">© OpenStreetMap contributors, via OpenFreeMap</p>
  <script src="https://unpkg.com/maplibre-gl@5.6.1/dist/maplibre-gl.js"></script>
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
      const map = new maplibregl.Map({
        container: "map",
        style: "https://tiles.openfreemap.org/styles/liberty",
        center: [-110.945, 31.893],
        zoom: 15,
        attributionControl: true
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      const zoomIn = document.querySelector(".maplibregl-ctrl-zoom-in");
      const zoomOut = document.querySelector(".maplibregl-ctrl-zoom-out");
      if (zoomIn) zoomIn.textContent = "In";
      if (zoomOut) zoomOut.textContent = "Out";
      const bounds = new maplibregl.LngLatBounds();
      data.pins.forEach(function (pin) {
        const wrap = document.createElement("div");
        wrap.className = "pin-wrap";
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
        new maplibregl.Marker({ element: wrap, anchor: "bottom" })
          .setLngLat([pin.longitude, pin.latitude])
          .addTo(map);
        bounds.extend([pin.longitude, pin.latitude]);
      });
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
        document.querySelectorAll("[data-pin]").forEach(function (node) {
          node.classList.toggle("selected", node.getAttribute("data-pin") === id);
        });
      };
      let announced = false;
      function fit() {
        try {
          map.resize();
          if (!bounds.isEmpty()) {
            map.fitBounds(bounds, {
              padding: { top: 120, bottom: 80, left: 36, right: 36 },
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
