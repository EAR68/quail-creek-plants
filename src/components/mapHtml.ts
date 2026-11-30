import { mapAnnouncement } from "@/components/mapAnnouncement";
import { MAPLIBRE_CSS, MAPLIBRE_JS, MAPLIBRE_VERSION } from "@/vendor/maplibre-gl-5.6.1";
import {
  LABEL_OVERHANG,
  MIN_MAP_VIEW,
  PIN_RADIUS,
  closeNeighborSource,
  clusterInViewSource,
  focusPaddingSource,
  focusedGapPaddingSource,
  mapPaddingSource,
  fieldClampPaddingSource,
  focusedPinPlacementSource,
  neighborLabelAnchorSource,
  selectedChipAnchorSource,
  numericFilterSource,
  separationSource,
  pinGroupTapSource,
  STYLE_READY_GRACE_MS,
  TILE_ERROR_RETRY_MS,
  TILE_STALL_MS,
} from "@/components/mapPageScript";
import { chromeKeepsCameraSource } from "@/components/mapCamera";
import { placeAttributionSource } from "@/components/mapAttribution";
import { labelPlaceSource } from "@/components/labelPlace";
import { tileErrorTestSource } from "@/components/mapTiles";
import { pinIcons } from "@/components/pinIcons";
import { mapChrome } from "@/components/safeInset";
import { NORMAL_CONTROLS_RIGHT } from "@/components/toolRow";

export type MapPinInput = {
  id: string;
  name: string;
  number: number;
  latitude: number;
  longitude: number;
  color: string;
  glyph?: string;
  opacity?: number;
  /** Draw the spot number instead of the plant icon. */
  numbered?: boolean;
  /** False for plants that are only context during spot mode. */
  tappable?: boolean;
  /** Circle radius in pixels. Spot markers use 30, and a selected spot uses 36. */
  radius?: number;
  strokeWidth?: number;
  stroke?: string;
  accessLabel?: string;
  /** A spot checked today wears a check badge once clustering is off. */
  checked?: boolean;
  /** Field-check name chip, "Plant N". */
  chip?: string;
  /** Queued offline edit. Draws a clock badge and a waiting chip. */
  waiting?: boolean;
  /** Shifts a chip when another spot shares this coordinate. */
  chipShift?: number;
};

/**
 * MapLibre is inlined from the pinned 5.6.1 dist files. The page does not load it from a CDN.
 * OpenFreeMap still serves the style and tiles, so those need a network connection. No API key.
 * OpenFreeMap serves OpenStreetMap data and is free for apps.
 * The official openstreetmap.org tile server is not used.
 * Pins, clusters, the selected ring, and labels are drawn in the WebGL canvas.
 * DOM markers stay stuck on this Android WebView, and left/top writes cancel drags.
 */
export function buildMapHtml(pins: readonly MapPinInput[], options?: { label?: string; fieldCheck?: boolean }): string {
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
  <style data-maplibre="${MAPLIBRE_VERSION}">${embedMapAsset(MAPLIBRE_CSS, "style")}</style>
  <style>
    html, body, #map { margin: 0; height: 100%; background: #E7D3B0; overflow: hidden; }
    body { position: relative; }
    .maplibregl-ctrl-attrib { font-size: 14px !important; max-width: calc(100% - 16px); }
    .map-credit { display: none !important; }
    .maplibregl-ctrl-attrib-button {
      width: 48px !important;
      height: 48px !important;
      min-width: 48px !important;
      min-height: 48px !important;
      max-width: 48px !important;
      max-height: 48px !important;
      border-radius: 24px !important;
      background-repeat: no-repeat !important;
      background-position: center !important;
      background-size: 24px 24px !important;
    }
    /* vc56: closed, the (i) is one clean 48dp white circle. MapLibre's own 24px
       compact box behind it showed as a second circle (Field check). */
    .maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show) {
      background: transparent !important;
      box-shadow: none !important;
      padding: 0 !important;
      min-height: 48px !important;
      min-width: 48px !important;
    }
    .maplibregl-ctrl-attrib.maplibregl-compact:not(.maplibregl-compact-show) .maplibregl-ctrl-attrib-button {
      background-color: #FFFFFF !important;
      box-shadow: 0 0 0 1px rgba(28, 20, 14, 0.25) !important;
    }
    .maplibregl-ctrl-top-right { top: 88px; right: 8px; z-index: 3; }
    .maplibregl-ctrl-group { border-radius: 12px !important; overflow: hidden; display: flex !important; flex-direction: column !important; }
    .maplibregl-ctrl-group button {
      width: 48px !important;
      height: 48px !important;
      font: 700 30px/48px sans-serif !important;
      padding: 0 !important;
      text-size-adjust: 100% !important;
      -webkit-text-size-adjust: 100% !important;
    }
  </style>
</head>
<body>
  <div id="map" role="region" aria-label="${label}"></div>
  <p class="map-credit" style="position:absolute;left:8px;bottom:8px;margin:0;background:#FFF9F0;color:#1C140E;font:400 16px/1.3 sans-serif;font-weight:400;padding:8px 10px;border-radius:8px;z-index:2;">© OpenStreetMap contributors, via OpenFreeMap</p>
  <script>
    window.qcPost = function (message) {
      try {
        if (message && (message.type === "milestone" || message.type === "map-loaded")) {
          if (!window.__qcMilestones) window.__qcMilestones = [];
          window.__qcMilestones.push(message.name || message.type);
        }
        var text = JSON.stringify(message);
        if (window.ReactNativeWebView) window.ReactNativeWebView.postMessage(text);
        else if (window.parent) window.parent.postMessage(text, "*");
      } catch (err) { /* The bridge can be missing while the page is parsing. */ }
    };
    window.onerror = function (message, source, lineno) {
      window.qcPost({ type: "log", level: "error", message: String(message) + " (" + (source || "") + ":" + (lineno || 0) + ")" });
    };
    window.addEventListener("unhandledrejection", function (event) {
      var reason = event && event.reason;
      window.qcPost({ type: "log", level: "error", message: String(reason && reason.message ? reason.message : reason) });
    });
    window.qcPost({ type: "milestone", name: "script-start" });
  </script>
  <script data-maplibre="${MAPLIBRE_VERSION}">${embedMapAsset(MAPLIBRE_JS, "script")}</script>
  <script>
    const data = ${payload};
    function post(message) {
      if (window.qcPost) window.qcPost(message);
    }
    function fail(reason, fatal) {
      post({ type: "error", reason: String(reason || "map"), fatal: !!fatal });
    }
    ${tileErrorTestSource}
    let tilesBroken = false;
    let tileErrors = 0;
    let tileGapReason = "";
    function noteTileGap(text) {
      if (!window.__mapLoadedPosted || !isTileOrGlyphError(text)) return;
      // Say what failed: a glyph or sprite fetch is not a missing map tile (VC52-03).
      const reason = /glyph|sprite|[/]fonts?[/]/i.test(String(text || "")) ? "glyph" : text === "offline" ? "offline" : "tiles";
      if (reason === "glyph") {
        // A font range failing (say, offline) on a fully drawn map is not
        // "Part of the map didn't load" (VC52-03).
        const drawn = window.__qcMap;
        if (drawn && drawn.areTilesLoaded && drawn.areTilesLoaded() && erroredTileCount() === 0) return;
      }
      tileErrors += 1;
      if (tilesBroken) {
        // A real tile failure after a glyph one: say so.
        if (tileGapReason === "glyph" && reason !== "glyph") {
          tileGapReason = reason;
          post({ type: "tiles-incomplete", reason: reason });
        }
        return;
      }
      tilesBroken = true;
      tileGapReason = reason;
      post({ type: "tiles-incomplete", reason: reason });
      if (tileErrors <= 2 && window.retryTiles) window.retryTiles();
    }
    /** Tiles MapLibre gave up on. It never asks for them again by itself (VC51-04). */
    function erroredTileCount() {
      const map = window.__qcMap;
      const caches = map && map.style && map.style.sourceCaches;
      let count = 0;
      if (!caches) return 0;
      Object.keys(caches).forEach(function (id) {
        const tiles = caches[id] && caches[id]._tiles;
        if (!tiles) return;
        Object.keys(tiles).forEach(function (key) {
          if (tiles[key] && tiles[key].state === "errored") count += 1;
        });
      });
      return count;
    }
    window.__qcErroredTiles = erroredTileCount;
    let firstTilesPosted = false;
    function noteTileGapReady() {
      // A new page tells the app once that its tiles are in, so a banner left
      // from the page before a reload clears (VC50-03).
      if (!firstTilesPosted && !tilesBroken && window.__mapLoadedPosted) {
        const fresh = window.__qcMap;
        if (fresh && fresh.areTilesLoaded && fresh.areTilesLoaded() && erroredTileCount() === 0 && !(window.__qcLostTileJson && window.__qcLostTileJson().length > 0) && !(typeof navigator !== "undefined" && navigator.onLine === false)) {
          firstTilesPosted = true;
          post({ type: "tiles-ready" });
        }
      }
      if (!tilesBroken) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) return;
      const map = window.__qcMap;
      if (!map || (map.areTilesLoaded && !map.areTilesLoaded())) return;
      // An errored tile counts as "loaded": the map is still blank there (VC51-04).
      if (erroredTileCount() > 0) return;
      // No TileJSON means no tiles were even asked for: "loaded" is not drawn (VC54-05).
      if (window.__qcLostTileJson && window.__qcLostTileJson().length > 0) return;
      const seen = tileErrors;
      setTimeout(function () {
        if (!tilesBroken || tileErrors !== seen) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        if (erroredTileCount() > 0) return;
        if (window.__qcLostTileJson && window.__qcLostTileJson().length > 0) return;
        tilesBroken = false;
        post({ type: "tiles-ready" });
      }, 800);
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
    let lastWarn = "";
    const originalConsoleWarn = console.warn;
    console.warn = function () {
      try {
        const parts = [];
        for (let i = 0; i < arguments.length; i++) parts.push(String(arguments[i]));
        const text = parts.join(" ").slice(0, 500);
        if (text && text !== lastWarn) {
          lastWarn = text;
          post({ type: "log", level: "warn", message: text });
        }
      } catch (err) {
        /* Keep the original console working even if the bridge fails. */
      }
      return originalConsoleWarn.apply(console, arguments);
    };
    /**
     * VC54-08 root cause: this used to create a throw-away WebGL context to test for
     * WebGL, just before the map made its own. In Android WebView the contexts are
     * virtualised on one GPU thread, and dropping the probe (lost at once in vc55,
     * garbage-collected later in vc54) left the map's new context with a dead drawing
     * buffer on about half of the cold starts after a fresh install: MapLibre drew every
     * frame, nothing reached the canvas, and the tan page background showed. Never
     * create a second context; the map's own context creation failing is caught below.
     */
    function webglAvailable() {
      try {
        return typeof window.WebGLRenderingContext !== "undefined" || typeof window.WebGL2RenderingContext !== "undefined";
      } catch (err) {
        return false;
      }
    }
    const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      fail("offline", true);
    } else if (!window.maplibregl) {
      fail("library", true);
    } else {
      const numericFilter = ${numericFilterSource};
      function boot(style, buffer) {
      let map;
      try {
        const options = {
          container: "map",
          style: style,
          center: [-110.945, 31.893],
          zoom: 15,
          maxZoom: 19,
          attributionControl: true,
          fadeDuration: 0,
          maxTileCacheSize: 64
        };
        if (buffer) {
          options.preserveDrawingBuffer = true;
          options.canvasContextAttributes = { antialias: false, preserveDrawingBuffer: true };
        }
        map = new maplibregl.Map(options);
      } catch (err) {
        const raw = err && err.message ? err.message : err;
        // No probe context any more (VC54-08): the map's own context failing is how a
        // missing WebGL shows up, so name it "webgl" for the app's fatal handling.
        const reason = /webgl/i.test(String(raw)) ? "webgl" : raw;
        report(raw);
        if (buffer) {
          try {
            map = new maplibregl.Map({
              container: "map",
              style: style,
              center: [-110.945, 31.893],
              zoom: 15,
              maxZoom: 19,
              attributionControl: true,
              fadeDuration: 0,
              maxTileCacheSize: 64
            });
          } catch (again) {
            const second = again && again.message ? again.message : again;
            fail(/webgl/i.test(String(second)) ? "webgl" : second, true);
            return;
          }
        } else {
          fail(reason, true);
          return;
        }
      }
      post({ type: "milestone", name: "map-constructed" });
      map.on("webglcontextlost", function () {
        post({ type: "webgl-lost" });
      });
      function retryTiles(stuck) {
        // reload() skips errored tiles, so drop those first; the next update
        // asks for them again (VC51-04). On reconnect (stuck) also drop tiles
        // whose requests hung, so they are asked for now, not when the held
        // request finally fails about 50 s later (VC52-02).
        const caches = map.style && map.style.sourceCaches ? map.style.sourceCaches : {};
        let dropped = 0;
        Object.keys(caches).forEach(function (id) {
          const cache = caches[id];
          if (!cache || !cache._tiles || !cache._removeTile) return;
          Object.keys(cache._tiles).forEach(function (key) {
            const state = cache._tiles[key] && cache._tiles[key].state;
            if (state === "errored" || (stuck === true && state === "loading")) {
              try { cache._removeTile(key); dropped += 1; } catch (err) { report(err && err.message ? err.message : err); }
            }
          });
        });
        const style = map.getStyle && map.getStyle();
        const sources = style && style.sources ? style.sources : {};
        Object.keys(sources).forEach(function (id) {
          const source = map.getSource(id);
          if (source && source.reload) {
            try { source.reload(); } catch (err) { report(err && err.message ? err.message : err); }
          }
        });
        if (typeof reloadTileJson === "function") reloadTileJson();
        if (dropped) post({ type: "log", level: "info", message: "tiles retry errored=" + dropped });
        if (map._update) map._update(true);
        else if (map.triggerRepaint) map.triggerRepaint();
      }
      window.retryTiles = retryTiles;
      /**
       * Basemap sources whose TileJSON request failed (say, a page built during a
       * hang). MapLibre never asks for it again, so they have no tile URLs and the
       * map stays blank until a restart (VC54-05).
       */
      function lostTileJson() {
        const style = map.getStyle && map.getStyle();
        const sources = style && style.sources ? style.sources : {};
        const lost = [];
        Object.keys(sources).forEach(function (id) {
          const source = map.getSource(id);
          if (!source || !source.url || typeof source.setUrl !== "function") return;
          if (source._tileJSONRequest) return;
          if (source.loaded && source.loaded() && source.tiles) return;
          lost.push(id);
        });
        return lost;
      }
      window.__qcLostTileJson = lostTileJson;
      function reloadTileJson() {
        const lost = lostTileJson();
        lost.forEach(function (id) {
          const source = map.getSource(id);
          try { source.setUrl(source.url); } catch (err) { report(err && err.message ? err.message : err); }
        });
        if (lost.length) post({ type: "log", level: "info", message: "tilejson retry " + lost.join(",") });
        return lost.length;
      }
      function mapHeartbeat() {
        let alive = false;
        try {
          alive = !!(map && map.getCenter && map.getCanvas && map.getCanvas());
        } catch (err) {
          alive = false;
        }
        post({ type: "heartbeat", alive: alive });
        checkPaint();
      }
      /**
       * VC54-08. On fresh-install cold starts the map's first WebGL drawing buffer can
       * be dead in Android WebView: MapLibre draws every frame, nothing reaches the
       * screen, the tan page shows (QA: 8/14). vc56 on the emulator, over CDP, on a
       * blank map: the canvas sampled through drawImage is fully transparent, a
       * repaint does not help, losing/restoring the context did not help (0 of 21
       * cold starts), and giving the canvas a new drawing buffer (any size change)
       * painted at once. So: sample the canvas the way the compositor gets it
       * (drawImage into a 2D canvas, in the render callback; the style's background
       * layer is opaque, so three transparent samples mean a dead buffer), and the
       * first time it is dead, resize the canvas by one CSS pixel and back. Only if
       * it is still dead, ask the app to rebuild the page.
       */
      let lastRenderAt = 0;
      let paintChecking = false;
      let paintStallPosted = false;
      let bufferReallocs = 0;
      // Only around start-up and on coming back into view, so an idle map is not
      // repainted every 5 s (QA's "no redraw loop" check).
      let paintChecksLeft = 3;
      map.on("render", function () { lastRenderAt = Date.now(); });
      document.addEventListener("visibilitychange", function () {
        if (document.visibilityState === "visible") paintChecksLeft = Math.max(paintChecksLeft, 1);
      });
      let paintProbe = null;
      function canvasAlphas() {
        try {
          const canvas = map.getCanvas();
          if (!canvas || !(canvas.width > 0) || !(canvas.height > 0)) return null;
          if (!paintProbe) {
            paintProbe = document.createElement("canvas");
            paintProbe.width = 1;
            paintProbe.height = 1;
          }
          const g = paintProbe.getContext("2d", { willReadFrequently: true });
          if (!g) return null;
          const out = [];
          [[0.5, 0.5], [0.25, 0.3], [0.75, 0.7]].forEach(function (at) {
            g.clearRect(0, 0, 1, 1);
            g.drawImage(canvas, Math.floor(canvas.width * at[0]), Math.floor(canvas.height * at[1]), 1, 1, 0, 0, 1, 1);
            out.push(g.getImageData(0, 0, 1, 1).data[3]);
          });
          return out;
        } catch (err) {
          return null;
        }
      }
      window.__qcCanvasAlphas = canvasAlphas;
      function backgroundOpaque() {
        try {
          const layers = map.getStyle().layers || [];
          const bg = layers.find(function (layer) { return layer.type === "background"; });
          if (!bg) return false;
          if (bg.layout && bg.layout.visibility === "none") return false;
          const opacity = map.getPaintProperty(bg.id, "background-opacity");
          return opacity === undefined || opacity === null || (typeof opacity === "number" && opacity >= 0.99);
        } catch (err) {
          return false;
        }
      }
      // A new drawing buffer: one CSS pixel narrower, then back, then draw.
      function reallocBuffer() {
        const container = map.getContainer();
        if (!container || !map.resize) return false;
        bufferReallocs += 1;
        post({ type: "paint-repair", reason: "buffer-realloc" });
        const before = container.style.width;
        container.style.width = "calc(100% - 1px)";
        map.resize();
        requestAnimationFrame(function () {
          container.style.width = before;
          map.resize();
          map.triggerRepaint();
          setTimeout(function () { checkPaint(true); }, 300);
        });
        return true;
      }
      // atLoad: the extra look at map load does not use up the start-up checks.
      function checkPaint(atLoad) {
        if (paintChecking || paintStallPosted || paintChecksLeft <= 0 || !window.__mapLoadedPosted) return;
        if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
        const size = map.getContainer().getBoundingClientRect();
        if (!(size.width > 0) || !(size.height > 0)) return;
        paintChecking = true;
        let settled = false;
        function decide(noFrame, alphas) {
          if (settled) return;
          settled = true;
          paintChecking = false;
          if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
          const blank = !noFrame && !!alphas && alphas.every(function (a) { return a === 0; }) && backgroundOpaque();
          if (!noFrame && !blank) {
            if (atLoad !== true) paintChecksLeft -= 1;
            return;
          }
          if (blank && bufferReallocs < 1 && reallocBuffer()) {
            paintChecksLeft = Math.max(paintChecksLeft, 1);
            return;
          }
          paintStallPosted = true;
          post({ type: "paint-stalled", reason: noFrame ? "no-frame" : "blank-frame" });
        }
        map.once("render", function () { decide(false, canvasAlphas()); });
        if (map.triggerRepaint) map.triggerRepaint();
        setTimeout(function () { decide(true, null); }, 1500);
      }
      window.mapHeartbeat = mapHeartbeat;
      setInterval(mapHeartbeat, 5000);
      window.restoreView = function (lng, lat, zoom) {
        if (!map.jumpTo || !Number.isFinite(lng) || !Number.isFinite(lat)) return;
        map.jumpTo({ center: [lng, lat], zoom: zoom });
      };
      map.on("moveend", function (event) {
        if (!map.getCenter) return;
        const center = map.getCenter();
        const gesture = !!(event && event.originalEvent);
        post({ type: "view", lng: center.lng, lat: center.lat, zoom: map.getZoom(), gesture: gesture });
      });
      function rewriteNumericFilters() {
        if (window.__numericFiltersApplied) return;
        try {
          const style = map.getStyle();
          if (!style || !style.layers || !style.layers.length) return;
          window.__numericFiltersApplied = true;
          let rewritten = 0;
          style.layers.forEach(function (layer) {
            if (!layer || !layer.id || !layer.filter) return;
            try {
              map.setFilter(layer.id, numericFilter(layer.filter));
              rewritten += 1;
            } catch (err) {
              report(err && err.message ? err.message : err);
            }
          });
          post({ type: "log", level: "info", message: "style.load setFilter done " + rewritten });
        } catch (err) {
          report(err && err.message ? err.message : err);
        }
      }
      if (window.ReactNativeWebView) {
        map.on("style.load", rewriteNumericFilters);
        if (map.isStyleLoaded && map.isStyleLoaded()) rewriteNumericFilters();
      }
      window.__qcMap = map;
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
      paintZoomButtons();
      const bounds = new maplibregl.LngLatBounds();
      data.pins.forEach(function (pin) {
        bounds.extend([pin.longitude, pin.latitude]);
      });
      let selectedId = null;
      let selectedSpot = null;
      let spotMode = data.pins.some(function (pin) { return pin.numbered; });
      let spotMerged = [];
      let mergedAtZoom = null;
      let labeledFar = data.pins.filter(function (pin) { return !(spotMode && pin.numbered); }).map(toFeature);
      let labeledNearby = [];
      var lastPlantsFar = null;
      let cullReject = {};
      const LABEL_ICON_RADIUS = ${PIN_RADIUS};
      const LABEL_SIDE_GAP = 8;
      ${labelPlaceSource}
      function stampAnchors(features, taken) {
        if (!map.project) return features;
        const canvas = map.getCanvas();
        const size = {
          width: canvas && canvas.clientWidth ? canvas.clientWidth : map.getContainer().getBoundingClientRect().width,
          height: canvas && canvas.clientHeight ? canvas.clientHeight : map.getContainer().getBoundingClientRect().height
        };
        const scale = Math.max(1, Number(window.__chrome && window.__chrome.fontScale) || 1);
        const textSize = 16 * scale;
        const sheet = Number(window.__chrome && window.__chrome.sheetHeight) || 0;
        const bounds = {
          width: size.width,
          height: size.height,
          textSize: textSize,
          cardTop: sheet > 0 ? size.height - sheet : 0,
          rects: labelObstacleRects(size)
        };
        const offsetIds = {};
        labeledNearby.forEach(function (feature) {
          const id = feature.properties && feature.properties.id;
          if (id) offsetIds[id] = true;
        });
        const obstacles = [];
        data.pins.forEach(function (pin) {
          if (offsetIds[pin.id]) return;
          const point = map.project([pin.longitude, pin.latitude]);
          obstacles.push({ id: pin.id, x: point.x, y: point.y, r: pin.id === selectedId ? 34 : 28 });
        });
        labeledNearby.forEach(function (feature) {
          const coords = feature.geometry && feature.geometry.coordinates;
          const id = feature.properties && feature.properties.id;
          if (!coords || !id) return;
          const point = map.project(coords);
          obstacles.push({ id: id, x: point.x, y: point.y, r: 28 });
        });
        return features.map(function (feature) {
          const coords = feature.geometry && feature.geometry.coordinates;
          if (!coords) return feature;
          const point = map.project(coords);
          const props = {};
          const current = feature.properties || {};
          Object.keys(current).forEach(function (key) { props[key] = current[key]; });
          const placed = placeLabel(props.name, point.x, point.y, props.id, obstacles, bounds, taken, props.id ? cullReject[props.id] : null);
          if (placed) {
            props.anchor = placed.anchor;
            props.maxWidth = placed.maxWidth;
            props.radial = placed.radial;
            props.hide = 0;
            taken.push(placed.box);
          } else {
            props.anchor = "left";
            props.maxWidth = 9;
            props.radial = (LABEL_ICON_RADIUS + LABEL_SIDE_GAP) / textSize;
            props.hide = 1;
          }
          return { type: "Feature", geometry: feature.geometry, properties: props };
        });
      }
      function anchorKey(features) {
        return features.map(function (feature) {
          const props = feature.properties || {};
          return String(props.id || "") + ":" + String(props.anchor || "") + ":" + String(props.hide || 0) + ":" + String(props.maxWidth || "") + ":" + String(props.radial || "");
        }).join("|");
      }
      function aimNeighborLabels() {
        const taken = [];
        const nextNear = stampAnchors(labeledNearby, taken);
        const nextFar = stampAnchors(labeledFar, taken);
        const farKey = anchorKey(nextFar);
        const nearKey = anchorKey(nextNear);
        if (farKey === window.__farAnchorKey && nearKey === window.__nearAnchorKey) return;
        window.__farAnchorKey = farKey;
        window.__nearAnchorKey = nearKey;
        const plants = map.getSource("plants");
        const nearby = map.getSource("nearby");
        lastPlantsFar = nextFar;
        if (plants) plants.setData({ type: "FeatureCollection", features: nextFar });
        if (nearby) nearby.setData({ type: "FeatureCollection", features: nextNear });
      }
      const LABEL_ZOOM = 16;
      const STREET_ZOOM = 17;
      const MAX_ZOOM = 19;
      const CLUSTER_PX = 54;
      const SPOT_MIN_ZOOM = 11;
      const mapPadding = ${mapPaddingSource};
      ${focusPaddingSource}
      ${fieldClampPaddingSource}
      ${focusedGapPaddingSource}
      ${separationSource}
      ${pinGroupTapSource}
      ${clusterInViewSource}
      ${closeNeighborSource}
      ${neighborLabelAnchorSource}
      ${selectedChipAnchorSource}
      ${focusedPinPlacementSource}
      const LABEL_FONT = ["Noto Sans Bold"];
      const iconSvgs = ${iconPayload};
      window.__chrome = ${JSON.stringify(mapChrome(0))};
      let pinFocused = false;
      const CLOSE_OFFSET = ${LABEL_OVERHANG};
      function samePadding(a, b) {
        if (!a || !b) return false;
        return ["top", "right", "bottom", "left"].every(function (side) {
          return Math.abs((Number(a[side]) || 0) - (Number(b[side]) || 0)) < 0.5;
        });
      }
      function applyPadding(pad) {
        // setPadding is a jumpTo: it stops any camera ease in flight. The app
        // re-sends the same chrome often, so skip a no-op (VC50-01).
        const current = map.getPadding ? map.getPadding() : null;
        if (!samePadding(current, pad)) map.setPadding(pad);
        const text = "padding-applied top=" + pad.top + " left=" + pad.left + " right=" + pad.right + " bottom=" + pad.bottom;
        if (text !== window.__padLog) {
          window.__padLog = text;
          post({ type: "log", level: "info", message: text });
        }
        return pad;
      }
      function readZoomBox() {
        const chrome = window.__chrome || {};
        const node = document.querySelector(".maplibregl-ctrl-top-right");
        const mapBox = map.getContainer().getBoundingClientRect();
        if (node && node.getBoundingClientRect) {
          const box = node.getBoundingClientRect();
          if (box.height > 0 && box.width > 0) {
            return { top: box.top - mapBox.top, height: box.height };
          }
        }
        const top = chrome.zoomTop == null ? Number(chrome.titleTop) || 0 : Number(chrome.zoomTop);
        const height = Number(chrome.zoomHeight) > 0 ? Number(chrome.zoomHeight) : 96;
        return { top: top, height: height };
      }
      function cameraPadding() {
        const size = map.getContainer().getBoundingClientRect();
        const viewport = { width: size.width, height: size.height };
        const chrome = window.__chrome || {};
        let pad;
        if (selectedId) {
          const zoom = readZoomBox();
          pad = focusedGapPadding({
            titleTop: chrome.titleTop,
            zoomTop: zoom.top,
            zoomHeight: zoom.height,
            sheetHeight: chrome.sheetHeight
          }, viewport);
        } else {
          pad = mapPadding(chrome);
          if (Number(chrome.movePanel) > 0) {
            var room = ${MIN_MAP_VIEW};
            var overflow = pad.top + pad.bottom + room - viewport.height;
            if (overflow > 0) {
              var nextTop = Math.max(0, pad.top - overflow);
              var still = nextTop + pad.bottom + room - viewport.height;
              var nextBottom = still > 0 ? Math.max(0, pad.bottom - still) : pad.bottom;
              pad = { top: nextTop, right: pad.right, bottom: nextBottom, left: pad.left };
            }
          } else if (Number(chrome.fieldCheck) > 0) {
            pad = fieldClampPadding(pad, viewport, chrome);
          } else {
            pad = clampMapPadding(pad, viewport, ${MIN_MAP_VIEW});
          }
        }
        const applied = applyPadding(pad);
        placeMoveCrosshair();
        return applied;
      }
      function placeMoveCrosshair() {
        let node = document.getElementById("move-crosshair");
        const chrome = window.__chrome || {};
        const panel = Number(chrome.movePanel) || 0;
        if (!(panel > 0)) {
          if (node) node.style.display = "none";
          return;
        }
        const container = map.getContainer();
        if (!node) {
          node = document.createElement("div");
          node.id = "move-crosshair";
          node.style.position = "absolute";
          node.style.width = "28px";
          node.style.height = "28px";
          node.style.marginLeft = "-14px";
          node.style.marginTop = "-14px";
          node.style.pointerEvents = "none";
          node.style.zIndex = "5";
          node.style.background = "linear-gradient(#FFFFFF,#FFFFFF) center/6px 28px no-repeat, linear-gradient(#FFFFFF,#FFFFFF) center/28px 6px no-repeat, linear-gradient(#1F1A17,#1F1A17) center/2px 28px no-repeat, linear-gradient(#1F1A17,#1F1A17) center/28px 2px no-repeat";
          container.appendChild(node);
        }
        const pad = map.getPadding ? map.getPadding() : { top: 0, right: 0, bottom: 0, left: 0 };
        const size = container.getBoundingClientRect();
        const x = (Number(pad.left) || 0) + (size.width - (Number(pad.left) || 0) - (Number(pad.right) || 0)) / 2;
        const y = (Number(pad.top) || 0) + (size.height - (Number(pad.top) || 0) - (Number(pad.bottom) || 0)) / 2;
        node.style.display = "block";
        node.style.setProperty("left", x + "px");
        node.style.setProperty("top", y + "px");
      }
      // Once the user has moved the map (a drag, pinch or the zoom buttons) or asked
      // for a view (Center on me, a pin, a cluster), a chrome change such as the tile
      // banner coming or going must never refit to all the pins (VC54-04).
      let userMovedCamera = false;
      map.on("movestart", function (event) {
        if (event && event.originalEvent) userMovedCamera = true;
      });
      window.__qcUserMovedCamera = function () { return userMovedCamera; };
      function noteCamera(reason, options) {
        if (reason !== "initial") userMovedCamera = true;
        let text = "camera " + reason;
        if (options && options.zoom != null) text += " zoom=" + options.zoom;
        if (options && options.maxZoom != null) text += " maxZoom=" + options.maxZoom;
        post({ type: "log", level: "info", message: text });
      }
      function easeCamera(options, reason) {
        const padding = options && options.padding ? options.padding : cameraPadding();
        const next = {};
        for (const key in options) next[key] = options[key];
        next.padding = padding;
        noteCamera(reason, next);
        map.easeTo(next);
      }
      // A zoom started by a tap runs after the tap's gesture has fully ended,
      // and is finished if something other than a new touch cuts it short (VC50-01).
      let lastTouchAt = 0;
      function tapCamera(options, reason) {
        const startedAt = Date.now();
        setTimeout(function () {
          if (lastTouchAt > startedAt) return;
          easeCamera(options, reason);
          const target = options.zoom;
          if (target == null) return;
          const easedAt = Date.now();
          map.once("moveend", function () {
            if (lastTouchAt > easedAt) return;
            if (Math.abs(map.getZoom() - target) < 0.05) return;
            post({ type: "log", level: "info", message: "camera " + reason + " finish zoom=" + target });
            map.jumpTo({ center: options.center, zoom: target });
          });
        }, 60);
      }
      function flyCamera(options, reason) {
        const padding = cameraPadding();
        const next = {};
        for (const key in options) next[key] = options[key];
        next.padding = padding;
        noteCamera(reason, next);
        map.flyTo(next);
      }
      function paddingFits(padding) {
        const size = map.getContainer().getBoundingClientRect();
        if (!(size.width > 0) || !(size.height > 0)) return true;
        return padding.left + padding.right < size.width && padding.top + padding.bottom < size.height;
      }
      function fitCamera(target, options, reason) {
        const padding = cameraPadding();
        if (!paddingFits(padding)) return;
        const next = { duration: 0, linear: true };
        if (options) {
          if (options.maxZoom != null) next.maxZoom = options.maxZoom;
          if (options.duration != null) next.duration = options.duration;
        }
        noteCamera(reason, next);
        map.fitBounds(target, next);
      }
      function metersBetween(a, b) {
        const radius = 6371000;
        const dLat = (b.latitude - a.latitude) * Math.PI / 180;
        const dLon = (b.longitude - a.longitude) * Math.PI / 180;
        const lat1 = a.latitude * Math.PI / 180;
        const lat2 = b.latitude * Math.PI / 180;
        const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
        return 2 * radius * Math.asin(Math.min(1, Math.sqrt(h)));
      }
      function separationZoom(pin) {
        let closest = Infinity;
        const tooClose = overlapMeters(MAX_ZOOM, pin.latitude);
        data.pins.forEach(function (item) {
          if (item.id === pin.id) return;
          const meters = metersBetween(pin, item);
          if (meters <= tooClose) return;
          if (meters < closest) closest = meters;
        });
        if (!(closest < Infinity)) return STREET_ZOOM;
        return Math.min(MAX_ZOOM, Math.max(STREET_ZOOM, zoomToSeparate(closest, pin.latitude) + 0.15));
      }
      function projectPin(origin, pin, zoom, cx, cy) {
        const scale = 156543.03392 * Math.cos(origin.latitude * Math.PI / 180) / Math.pow(2, zoom + 1);
        const north = (pin.latitude - origin.latitude) * 111320;
        const east = (pin.longitude - origin.longitude) * 111320 * Math.cos(origin.latitude * Math.PI / 180);
        return { x: cx + east / scale, y: cy - north / scale };
      }
      function domObstacle(node) {
        if (!node || !node.getBoundingClientRect) return null;
        const mapBox = map.getContainer().getBoundingClientRect();
        const box = node.getBoundingClientRect();
        if (!(box.width > 0) || !(box.height > 0)) return null;
        return {
          left: box.left - mapBox.left,
          top: box.top - mapBox.top,
          right: box.right - mapBox.left,
          bottom: box.bottom - mapBox.top
        };
      }
      // Label collision uses the buttons themselves. Camera padding and the
      // control column stay in obstacleRects, which only frames the camera.
      function labelObstacleRects(size) {
        const chrome = window.__chrome || {};
        const rects = [];
        const passed = chrome.controlRects;
        if (passed && passed.length) {
          for (let i = 0; i < passed.length; i += 1) {
            const rect = passed[i];
            if (!rect) continue;
            const left = Number(rect.left) || 0;
            const top = Number(rect.top) || 0;
            const right = Number(rect.right) || 0;
            const bottom = Number(rect.bottom) || 0;
            if (right > left && bottom > top) rects.push({ left: left, top: top, right: right, bottom: bottom });
          }
        }
        [".maplibregl-ctrl-top-right", ".map-credit", ".maplibregl-ctrl-attrib"].forEach(function (selector) {
          const box = domObstacle(document.querySelector(selector));
          if (box) rects.push(box);
        });
        const sheet = Number(chrome.sheetHeight) || 0;
        if (sheet > 0) rects.push({ left: 0, top: size.height - sheet, right: size.width, bottom: size.height });
        return rects;
      }
      function obstacleRects(size) {
        const chrome = window.__chrome || {};
        const titleTop = Number(chrome.titleTop) || 0;
        const zoom = readZoomBox();
        const zoomTop = zoom.top;
        const zoomHeight = zoom.height;
        const rightInset = Number(chrome.rightInset) || 0;
        const sheet = Number(chrome.sheetHeight) || 0;
        const columnLeft = 16;
        const columnRight = Number(chrome.controlsRight) || ${NORMAL_CONTROLS_RIGHT};
        const reportedTools = Number(chrome.toolsTop) || 0;
        const toolsBottom = Math.max(reportedTools, titleTop + 236);
        const browse = chrome.browseControls !== 0;
        const zoomWidth = Math.max(48, Math.round(Number(chrome.zoomButton) || 48));
        const rects = [
          { left: size.width - rightInset - zoomWidth, top: zoomTop, right: size.width - rightInset, bottom: zoomTop + zoomHeight }
        ];
        if (browse) rects.unshift({ left: columnLeft, top: titleTop, right: columnRight, bottom: toolsBottom });
        if (sheet > 0) rects.push({ left: 0, top: size.height - sheet, right: size.width, bottom: size.height });
        return rects;
      }
      function hitsObstacle(x, y, rects, margin) {
        for (let i = 0; i < rects.length; i += 1) {
          const rect = rects[i];
          if (x >= rect.left - margin && x <= rect.right + margin && y >= rect.top - margin && y <= rect.bottom + margin) return true;
        }
        return false;
      }
      function frameIsClear(pin, zoom, cx, cy, size, pad) {
        const rects = obstacleRects(size);
        const margin = 26;
        const points = [];
        data.pins.forEach(function (item) {
          if (item.id === pin.id) return;
          const point = projectPin(pin, item, zoom, cx, cy);
          point.dist = Math.hypot(point.x - cx, point.y - cy);
          points.push(point);
        });
        const far = [];
        points.forEach(function (point) {
          if (point.dist < 60) return;
          far.push(point);
        });
        const parent = far.map(function (_, index) { return index; });
        function find(index) {
          if (parent[index] !== index) parent[index] = find(parent[index]);
          return parent[index];
        }
        for (let i = 0; i < far.length; i += 1) {
          for (let j = i + 1; j < far.length; j += 1) {
            if (Math.hypot(far[i].x - far[j].x, far[i].y - far[j].y) < 54) parent[find(j)] = find(i);
          }
        }
        const groups = {};
        far.forEach(function (point, index) {
          const root = find(index);
          if (!groups[root]) groups[root] = [];
          groups[root].push(point);
        });
        const sheet = Number(window.__chrome && window.__chrome.sheetHeight) || 0;
        const cardTop = size.height - sheet;
        const roots = Object.keys(groups);
        for (let i = 0; i < roots.length; i += 1) {
          const group = groups[roots[i]];
          let x = 0;
          let y = 0;
          group.forEach(function (point) { x += point.x; y += point.y; });
          x /= group.length;
          y /= group.length;
          const drawn = x + 24 >= 0 && x - 24 <= size.width && y + 24 >= 0 && y - 24 <= size.height;
          if (drawn && !clusterFullyInView(x, y, 24, size, pad)) return false;
          if (drawn && hitsObstacle(x, y, rects, margin)) return false;
          if (group.length === 1 && zoom >= LABEL_ZOOM && sheet > 0) {
            const labelTop = y - 80;
            const labelBottom = y + 80;
            const labelLeft = x - 80;
            const labelRight = x + 80;
            const labelSeen = labelRight >= 0 && labelLeft <= size.width && labelBottom >= 0 && labelTop <= size.height;
            if (labelSeen && labelBottom > cardTop && labelTop < size.height) return false;
          }
        }
        if (points.some(function (point) { return point.dist < 60; }) && hitsObstacle(cx + CLOSE_OFFSET, cy - CLOSE_OFFSET, rects, margin)) return false;
        return true;
      }
      function chooseFrameZoom(pin, cx, cy, size, pad) {
        const want = separationZoom(pin);
        const steps = [];
        for (let zoom = want; zoom <= MAX_ZOOM + 0.001; zoom += 0.05) steps.push(Math.min(MAX_ZOOM, Math.round(zoom * 100) / 100));
        for (let zoom = want - 0.05; zoom >= 14; zoom -= 0.05) steps.push(Math.round(zoom * 100) / 100);
        for (let i = 0; i < steps.length; i += 1) {
          if (frameIsClear(pin, steps[i], cx, cy, size, pad)) return steps[i];
        }
        return want;
      }
      function chipSize(name, textSize) {
        const maxWidth = textSize * 9;
        const words = String(name || "").split(/\\s+/).filter(Boolean);
        let textWidth = null;
        try {
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          if (ctx) {
            ctx.font = "700 " + textSize + "px sans-serif";
            textWidth = function (text) { return ctx.measureText(text).width; };
          }
        } catch (err) {
          textWidth = null;
        }
        const charW = textSize * 0.6;
        function widthOf(text) {
          if (textWidth) return textWidth(text);
          return Math.max(charW, String(text).length * charW);
        }
        const lines = [];
        let current = "";
        words.forEach(function (word) {
          const next = current ? current + " " + word : word;
          if (current && widthOf(next) > maxWidth) {
            lines.push(current);
            current = word;
          } else {
            current = next;
          }
        });
        if (current) lines.push(current);
        let widest = textSize;
        lines.forEach(function (line) { widest = Math.max(widest, widthOf(line)); });
        if (!textWidth && lines.length > 1) widest = Math.max(widest, maxWidth);
        widest = Math.min(maxWidth, widest);
        const lineCount = Math.max(1, Math.min(4, lines.length || 1));
        return { w: widest + 4, h: lineCount * textSize * 1.15 + 4 };
      }
      function neighborPinBounds(pin, zoom, size, pad) {
        let minX = pad.left;
        let maxX = size.width - pad.right;
        let minY = pad.top;
        let maxY = size.height - pad.bottom;
        let separable = false;
        data.pins.forEach(function (item) {
          if (item.id === pin.id) return;
          const meters = metersBetween(pin, item);
          if (!(meters <= 40)) return;
          if (meters <= overlapMeters(zoom, pin.latitude)) return;
          separable = true;
          const off = projectPin(pin, item, zoom, 0, 0);
          minX = Math.max(minX, pad.left - off.x);
          maxX = Math.min(maxX, size.width - pad.right - off.x);
          minY = Math.max(minY, pad.top - off.y);
          maxY = Math.min(maxY, size.height - pad.bottom - off.y);
        });
        if (separable && !(maxX >= minX)) return null;
        if (!(maxY >= minY)) maxY = size.height - pad.bottom;
        // Let the pin sit higher than the camera padding. A neighbor to the
        // south keeps its name off the card, and the chip fit still clears
        // the controls.
        minY = 24;
        if (!(maxX >= minX) || !(maxY >= minY)) return null;
        return { minX: minX, maxX: maxX, minY: minY, maxY: maxY };
      }
      function neighborOffsets(pin, zoom) {
        const list = [];
        data.pins.forEach(function (item) {
          if (item.id === pin.id) return;
          const meters = metersBetween(pin, item);
          if (!(meters <= 40)) return;
          if (meters <= overlapMeters(zoom, pin.latitude)) return;
          const off = projectPin(pin, item, zoom, 0, 0);
          list.push({ dx: off.x, dy: off.y, r: 24 });
        });
        return list;
      }
      function centerForScreenPoint(pin, zoom, sx, sy, cx, cy) {
        const scale = 156543.03392 * Math.cos(pin.latitude * Math.PI / 180) / Math.pow(2, zoom + 1);
        const east = (cx - sx) * scale;
        const north = (sy - cy) * scale;
        const latRad = pin.latitude * Math.PI / 180;
        return [
          pin.longitude + east / (111320 * Math.cos(latRad)),
          pin.latitude + north / 111320
        ];
      }
      let focusedAnchor = "left";
      let focusedOffset = { dx: 96, dy: -96 };
      function chipBoxAt(anchor, w, h, textSize) {
        const layoutEm = 24;
        const scale = textSize / layoutEm;
        const radial = 1.35 * layoutEm;
        const baseline = 7;
        let ox = 0;
        let oy = 0;
        if (anchor === "top") oy = radial - baseline;
        else if (anchor === "bottom") oy = -radial + baseline;
        else if (anchor === "left") ox = radial;
        else ox = -radial;
        const ax = ox * scale;
        const ay = oy * scale;
        let left = ax;
        let top = ay;
        if (anchor === "top") { left = ax - w / 2; top = ay; }
        else if (anchor === "bottom") { left = ax - w / 2; top = ay - h; }
        else if (anchor === "left") { left = ax; top = ay - h / 2; }
        else { left = ax - w; top = ay - h / 2; }
        return { left: left, top: top, right: left + w, bottom: top + h };
      }
      function offsetBesideChip(anchor, w, h, textSize, sx, sy) {
        const box = chipBoxAt(anchor, w, h, textSize);
        const options = [[96, -96], [-96, -96], [0, -120], [0, 120], [140, 0], [-140, 0], [96, 96], [-96, 96]];
        const sizeNow = map.getContainer().getBoundingClientRect();
        const rects = sx == null ? null : obstacleRects(sizeNow);
        const sheetNow = Number(window.__chrome && window.__chrome.sheetHeight) || 0;
        const cardTop = sizeNow.height - sheetNow;
        let backup = null;
        for (let i = 0; i < options.length; i += 1) {
          const dx = options[i][0];
          const dy = options[i][1];
          if (Math.hypot(dx, dy) < 68) continue;
          if (dx >= box.left - 24 && dx <= box.right + 24 && dy >= box.top - 24 && dy <= box.bottom + 24) continue;
          if (rects && hitsObstacle(sx + dx, sy + dy, rects, 22)) {
            if (!backup) backup = { dx: dx, dy: dy };
            continue;
          }
          if (sheetNow > 0 && sy + dy + textSize * 1.15 * 3 + 48 > cardTop) {
            if (!backup) backup = { dx: dx, dy: dy };
            continue;
          }
          return { dx: dx, dy: dy };
        }
        return backup || { dx: 96, dy: -96 };
      }
      function frameNeighbors(pin) {
        const size = map.getContainer().getBoundingClientRect();
        const zoomBox = readZoomBox();
        const chrome = window.__chrome || {};
        const pad = focusedGapPadding({
          titleTop: chrome.titleTop,
          zoomTop: zoomBox.top,
          zoomHeight: zoomBox.height,
          sheetHeight: chrome.sheetHeight
        }, { width: size.width, height: size.height });
        const roomX = Math.max(0, size.width - pad.left - pad.right);
        const roomY = Math.max(0, size.height - pad.top - pad.bottom);
        const cx = pad.left + roomX / 2;
        const cy = pad.top + roomY / 2;
        function keepsLocalsSeparate(zoom) {
          let ok = true;
          data.pins.forEach(function (item) {
            if (!ok || item.id === pin.id) return;
            const meters = metersBetween(pin, item);
            if (!(meters <= 40) || meters <= overlapMeters(MAX_ZOOM, pin.latitude)) return;
            if (meters <= overlapMeters(zoom, pin.latitude)) ok = false;
          });
          return ok;
        }
        function localsOnScreen(zoom) {
          let ok = true;
          data.pins.forEach(function (item) {
            if (!ok || item.id === pin.id) return;
            const meters = metersBetween(pin, item);
            if (meters > 40 || meters <= overlapMeters(MAX_ZOOM, pin.latitude)) return;
            const point = projectPin(pin, item, zoom, cx, cy);
            if (point.x < -24 || point.x > size.width + 24 || point.y < -24 || point.y > size.height + 24) ok = false;
          });
          return ok;
        }
        let pickedZoom = separationZoom(pin);
        if (size.width > 0 && size.height > 0) {
          for (let zoom = MAX_ZOOM; zoom >= 14 - 0.001; zoom -= 0.05) {
            const step = Math.round(Math.min(MAX_ZOOM, zoom) * 100) / 100;
            if (!keepsLocalsSeparate(step) || !localsOnScreen(step)) continue;
            pickedZoom = step;
            break;
          }
        }
        focusedAnchor = "left";
        focusedOffset = { dx: 96, dy: -96 };
        showSelected(pin.id, pickedZoom);
        easeCamera({
          center: [pin.longitude, pin.latitude],
          zoom: pickedZoom,
          duration: 450,
          padding: pad
        }, "see-where");
        if (map.getLayer("selected-label")) map.setLayoutProperty("selected-label", "visibility", "none");
      }
      ${chromeKeepsCameraSource}
      ${placeAttributionSource}
      function chromeCameraKey(value) {
        const chrome = value || {};
        return [chrome.titleTop, chrome.toolsTop, chrome.zoomTop, chrome.zoomHeight, chrome.rightInset, chrome.sheetHeight, chrome.controlsRight, chrome.browseControls].join(",");
      }
      window.setChrome = function (chrome) {
        if (!chrome) return;
        const previousChrome = window.__chrome;
        const previousSheet = previousChrome && previousChrome.sheetHeight ? previousChrome.sheetHeight : 0;
        const nextSheet = chrome.sheetHeight || 0;
        const sameCamera = chromeCameraKey(previousChrome) === chromeCameraKey(chrome);
        // React applies chrome before the selection. Save the pre-tap camera
        // here, before fit or the gap pan can move it. Re-selection no-ops.
        if (!cameraBeforePin && !selectedId && nextSheet > 0) rememberCamera();
        window.__chrome = chrome;
        applyFontScale();
        // The zoom column first: the (i) button steps left of it when they'd overlap (VC54-02).
        const zoomFirst = document.querySelector(".maplibregl-ctrl-top-right");
        if (zoomFirst) {
          if (chrome.zoomTop != null) zoomFirst.style.top = chrome.zoomTop + "px";
          if (chrome.rightInset != null) zoomFirst.style.right = chrome.rightInset + "px";
        }
        placeAttribution(chrome);
        neighborLabelsVisible(!selectedId);
        if (chromeKeepsCamera(previousChrome, chrome, didFit, !!selectedId, window.__chromeApplied)) {
          const zoomCtrl = document.querySelector(".maplibregl-ctrl-top-right");
          if (zoomCtrl) {
            if (chrome.zoomTop != null) zoomCtrl.style.top = chrome.zoomTop + "px";
            if (chrome.rightInset != null) zoomCtrl.style.right = chrome.rightInset + "px";
          }
          cameraPadding();
          if (!selectedId && map.getSource && map.getSource("plants")) {
            cullReject = {};
            cullMiss = {};
            cullPass = 0;
            commitLabels();
          }
          return;
        }
        window.__chromeApplied = true;
        // A later control-rect measurement must not refit the camera. That
        // measurement arrives after Close has restored the view.
        if (sameCamera) {
          var previousPanel = previousChrome && previousChrome.movePanel ? Number(previousChrome.movePanel) : 0;
          var nextPanel = Number(chrome.movePanel) || 0;
          var previousTop = previousChrome && previousChrome.moveTop ? Number(previousChrome.moveTop) : 0;
          var nextTop = Number(chrome.moveTop) || 0;
          var previousCover = previousChrome && previousChrome.fieldCover ? Number(previousChrome.fieldCover) : 0;
          var nextCover = Number(chrome.fieldCover) || 0;
          var previousStack = previousChrome && previousChrome.toolsTop ? Number(previousChrome.toolsTop) : 0;
          var nextStack = Number(chrome.toolsTop) || 0;
          var previousCard = previousChrome && previousChrome.fieldCard ? Number(previousChrome.fieldCard) : 0;
          var nextCard = Number(chrome.fieldCard) || 0;
          var fieldStackMoved = Number(chrome.fieldCheck) > 0 && (previousStack !== nextStack || previousCard !== nextCard);
          if (previousPanel !== nextPanel || previousTop !== nextTop || previousCover !== nextCover || fieldStackMoved) cameraPadding();
          if (!selectedId && map.getSource && map.getSource("plants")) {
            cullReject = {};
            cullMiss = {};
            cullPass = 0;
            commitLabels();
          }
          return;
        }
        const ctrl = document.querySelector(".maplibregl-ctrl-top-right");
        if (ctrl) {
          if (chrome.zoomTop != null) ctrl.style.top = chrome.zoomTop + "px";
          if (chrome.rightInset != null) ctrl.style.right = chrome.rightInset + "px";
        }
        if (selectedId && cameraBeforePin && previousSheet > 0 && nextSheet === 0) return;
        if (!selectedId && nextSheet > 0) return;
        if (restoredView && !selectedId && nextSheet === 0) {
          restoredView = false;
          return;
        }
        cameraPadding();
        if (selectedId && (pinFocused || nextSheet !== previousSheet)) {
          const pin = findPin(selectedId);
          if (pin) {
            if (pinFocused) {
              frameNeighbors(pin);
              return;
            }
            const point = map.project([pin.longitude, pin.latitude]);
            const size = map.getContainer().getBoundingClientRect();
            const pad = map.getPadding ? map.getPadding() : { top: 0, right: 0, bottom: 0, left: 0 };
            const hidden = point.y > size.height - pad.bottom || point.y < pad.top || point.x < pad.left || point.x > size.width - pad.right;
            if (hidden) easeCamera({ center: [pin.longitude, pin.latitude], duration: 350 }, "selected");
            return;
          }
        }
        if (selectedId || cameraBeforePin || restoredView) {
          restoredView = false;
          return;
        }
        // Field check panels open and close around every save. The admin is
        // working at a spot: keep their zoom, never refit to all pins (VC50-05).
        if (fieldCheckOn) return;
        // The resident map does the same once the user has moved it (VC54-04).
        if (userMovedCamera) return;
        didFit = false;
        fit();
      };
      function iconName(glyph) {
        const text = String(glyph || "");
        if (text.indexOf("🌵") !== -1) return "cactus";
        if (text.indexOf("🌼") !== -1 || text.indexOf("🌸") !== -1) return "flower";
        return "leaf";
      }
      // The field marks (checked today, waiting to save) live on the page, so a
      // feature rebuilt later (label placement on zoom, a selection) keeps them
      // (vc54: the ✓ vanished after a zoom).
      var fieldMarkMap = null;
      function fieldMarkOf(pin, key) {
        const mark = fieldMarkMap && fieldMarkMap[String(pin.id) + ":" + String(pin.number || 1)];
        if (mark) return mark[key] ? 1 : 0;
        return pin[key] ? 1 : 0;
      }
      function applyFieldMarks(features) {
        (features || []).forEach(function (feature) {
          const props = feature && feature.properties;
          if (!props) return;
          props.checked = fieldMarkOf(props, "checked");
          props.waiting = fieldMarkOf(props, "waiting");
        });
      }
      function toFeature(pin) {
        return {
          type: "Feature",
          geometry: { type: "Point", coordinates: [pin.longitude, pin.latitude] },
          properties: {
            id: pin.id,
            name: pin.name,
            icon: iconName(pin.glyph),
            number: pin.number || 1,
            label: pin.label || null,
            color: pin.color || "#2F5D3A",
            opacity: pin.opacity == null ? 1 : pin.opacity,
            "numbered": pin.numbered ? 1 : 0,
            tappable: pin.tappable === false ? 0 : 1,
            radius: pin.radius || 24,
            strokeWidth: pin.strokeWidth || 3,
            stroke: pin.stroke || "#FFFFFF",
            zoomIn: pin.zoomIn ? 1 : 0,
            checked: fieldMarkOf(pin, "checked"),
            chip: pin.chip || "",
            waiting: fieldMarkOf(pin, "waiting"),
            chipShift: pin.chipShift || 0
          }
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
          function giveUp(reason) {
            if (reason) report("icon " + kind + " " + reason);
            try { resolve(drawFallback(kind)); } catch (err) { resolve(null); }
          }
          try {
            const svg = iconSvgs[kind];
            if (!svg) {
              giveUp("");
              return;
            }
            const image = new Image();
            image.onload = function () {
              try {
                const canvas = document.createElement("canvas");
                canvas.width = 64;
                canvas.height = 64;
                const g = canvas.getContext("2d");
                if (!g) {
                  giveUp("canvas");
                  return;
                }
                g.clearRect(0, 0, 64, 64);
                g.drawImage(image, 0, 0, 64, 64);
                const pixels = g.getImageData(0, 0, 64, 64);
                const center = (32 * 64 + 32) * 4;
                if (pixels.data[center + 3] < 200) resolve(drawFallback(kind));
                else resolve(pixels);
              } catch (err) {
                giveUp(err && err.message ? err.message : "raster");
              }
            };
            image.onerror = function () {
              giveUp("decode");
            };
            image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svg);
          } catch (err) {
            giveUp(err && err.message ? err.message : "start");
          }
        });
      }
      const iconBitmaps = {};
      let iconsReady = null;
      function prepareIcons() {
        if (!iconsReady) {
          post({ type: "milestone", name: "icons-start" });
          iconsReady = Promise.all(["leaf", "cactus", "flower"].map(function (kind) {
            return loadIcon(kind).then(function (pixels) {
              if (pixels) iconBitmaps[kind] = pixels;
            });
          })).then(function () {
            const ready = !!(iconBitmaps.leaf && iconBitmaps.cactus && iconBitmaps.flower);
            post({ type: "milestone", name: ready ? "icons-ready" : "icons-fallback" });
          }).catch(function (err) {
            report(err && err.message ? err.message : err);
            post({ type: "milestone", name: "icons-fallback" });
          });
        }
        return iconsReady;
      }
      function clearIcon() {
        try {
          const canvas = document.createElement("canvas");
          canvas.width = 1;
          canvas.height = 1;
          const g = canvas.getContext("2d");
          if (!g) return null;
          return g.getImageData(0, 0, 1, 1);
        } catch (err) {
          return null;
        }
      }
      map.on("styleimagemissing", function (event) {
        const id = event && event.id;
        if (!id || id === "leaf" || id === "cactus" || id === "flower" || map.hasImage(id)) return;
        try {
          const image = clearIcon();
          if (image) map.addImage(id, image);
        } catch (err) {
          /* A missing sprite must not stop the style from painting. */
        }
      });
      function addLabelChip() {
        const canvas = document.createElement("canvas");
        const ratio = 2;
        const size = 48;
        canvas.width = size * ratio;
        canvas.height = size * ratio;
        const g = canvas.getContext("2d");
        if (!g) return;
        const radius = 12 * ratio;
        const inset = ratio;
        const x = inset;
        const y = inset;
        const w = canvas.width - inset * 2;
        const h = canvas.height - inset * 2;
        g.beginPath();
        g.moveTo(x + radius, y);
        g.arcTo(x + w, y, x + w, y + h, radius);
        g.arcTo(x + w, y + h, x, y + h, radius);
        g.arcTo(x, y + h, x, y, radius);
        g.arcTo(x, y, x + w, y, radius);
        g.closePath();
        g.fillStyle = "#FFFFFF";
        g.strokeStyle = "#EADBC2";
        g.lineWidth = 2 * ratio;
        g.fill();
        g.stroke();
        const image = g.getImageData(0, 0, canvas.width, canvas.height);
        if (!map.hasImage("field-chip")) {
          const ink = document.createElement("canvas");
          ink.width = canvas.width;
          ink.height = canvas.height;
          const inkPen = ink.getContext("2d");
          if (inkPen) {
            inkPen.beginPath();
            inkPen.moveTo(x + radius, y);
            inkPen.arcTo(x + w, y, x + w, y + h, radius);
            inkPen.arcTo(x + w, y + h, x, y + h, radius);
            inkPen.arcTo(x, y + h, x, y, radius);
            inkPen.arcTo(x, y, x + w, y, radius);
            inkPen.closePath();
            inkPen.fillStyle = "#FFFFFF";
            inkPen.strokeStyle = "#1F1A17";
            inkPen.lineWidth = 4;
            inkPen.fill();
            inkPen.stroke();
            map.addImage("field-chip", inkPen.getImageData(0, 0, ink.width, ink.height), {
              pixelRatio: ratio,
              stretchX: [[24, 72]],
              stretchY: [[24, 72]],
              content: [16, 16, 80, 80]
            });
          }
        }
        if (!map.hasImage("label-chip")) {
          map.addImage("label-chip", image, {
            pixelRatio: ratio,
            stretchX: [[24, 72]],
            stretchY: [[24, 72]],
            content: [16, 16, 80, 80]
          });
        }
      }
      /** A small white clock for the waiting badge (VC53-03). */
      function addWaitClockImage() {
        if (map.hasImage("wait-clock")) return true;
        const ratio = Math.max(1, Math.round(window.devicePixelRatio || 1));
        const size = 16 * ratio;
        const canvas = document.createElement("canvas");
        canvas.width = size;
        canvas.height = size;
        const g = canvas.getContext("2d");
        if (!g) return false;
        const c = size / 2;
        g.strokeStyle = "#FFFFFF";
        g.lineCap = "round";
        g.lineWidth = 1.75 * ratio;
        g.beginPath();
        g.arc(c, c, c - 1.5 * ratio, 0, Math.PI * 2);
        g.stroke();
        g.beginPath();
        g.moveTo(c, c);
        g.lineTo(c, c - 4.5 * ratio);
        g.moveTo(c, c);
        g.lineTo(c + 3.5 * ratio, c);
        g.stroke();
        map.addImage("wait-clock", g.getImageData(0, 0, size, size), { pixelRatio: ratio });
        return true;
      }
      function selectedLabelLayout() {
        return {
          "text-field": ["get", "name"],
          "text-font": LABEL_FONT,
          "text-size": 16,
          "text-max-width": 9,
          "text-line-height": 1.15,
          "text-variable-anchor": ["right", "left", "top", "bottom"],
          "text-radial-offset": 1.35,
          "text-justify": "auto",
          // Always shown, and it now takes its place in the collision grid, so a
          // neighbour's name (OJ-1 beside OJ-2) drops instead of drawing on it (vc56 item 3).
          "text-allow-overlap": true,
          "text-ignore-placement": false,
          "icon-image": "label-chip",
          "icon-text-fit": "both",
          "icon-text-fit-padding": [6, 10, 6, 10],
          "icon-allow-overlap": true,
          "icon-ignore-placement": false,
          "symbol-sort-key": 1000,
          "visibility": "none"
        };
      }
      function paintZoomButtons() {
        const chrome = window.__chrome || {};
        const size = Math.max(48, Math.round(Number(chrome.zoomButton) || 48));
        let fontSize = Math.round(Number(chrome.zoomFont) || Math.round(size * 0.62));
        if (fontSize > size - 4) fontSize = size - 4;
        const zoomIn = document.querySelector(".maplibregl-ctrl-zoom-in");
        const zoomOut = document.querySelector(".maplibregl-ctrl-zoom-out");
        if (zoomIn) {
          zoomIn.textContent = "+";
          zoomIn.setAttribute("aria-label", "Zoom in");
          zoomIn.style.setProperty("width", size + "px", "important");
          zoomIn.style.setProperty("height", size + "px", "important");
          zoomIn.style.setProperty("font-size", fontSize + "px", "important");
          zoomIn.style.setProperty("line-height", size + "px", "important");
          zoomIn.style.setProperty("background-image", "none", "important");
        }
        if (zoomOut) {
          zoomOut.textContent = "\u2212";
          zoomOut.setAttribute("aria-label", "Zoom out");
          zoomOut.style.setProperty("width", size + "px", "important");
          zoomOut.style.setProperty("height", size + "px", "important");
          zoomOut.style.setProperty("font-size", fontSize + "px", "important");
          zoomOut.style.setProperty("line-height", size + "px", "important");
          zoomOut.style.setProperty("background-image", "none", "important");
        }
        const full = Math.max(1, Number(chrome.fontScale) || 1);
        const credit = document.querySelector(".map-credit");
        if (credit) {
          credit.style.fontSize = Math.round(16 * full) + "px";
          credit.style.fontWeight = "400";
          credit.style.display = "none";
        }
        const attribs = document.querySelectorAll(".maplibregl-ctrl-attrib");
        for (let index = 0; index < attribs.length; index += 1) {
          const attrib = attribs[index];
          attrib.style.display = index === 0 ? "" : "none";
          if (index !== 0) continue;
          attrib.style.fontSize = "14px";
          attrib.classList.add("maplibregl-compact");
          attrib.classList.remove("maplibregl-compact-show");
          attrib.removeAttribute("open");
          const button = attrib.querySelector(".maplibregl-ctrl-attrib-button");
          if (button) {
            button.style.setProperty("width", "48px", "important");
            button.style.setProperty("height", "48px", "important");
            button.style.setProperty("background-repeat", "no-repeat", "important");
            button.style.setProperty("background-position", "center", "important");
            button.style.setProperty("background-size", "24px 24px", "important");
          }
        }
        // Field check keeps the credits behind the info button at every size,
        // so the long line never covers a pin (VC51-02).
        if (full < 1.5 && attribs[0] && !(Number(chrome.fieldCheck) > 0)) {
          attribs[0].classList.remove("maplibregl-compact", "maplibregl-compact-show");
          attribs[0].setAttribute("open", "");
        }
      }
      function applyFontScale() {
        paintZoomButtons();
        const scale = Math.max(1, Number(window.__chrome && window.__chrome.fontScale) || 1);
        const size = 16 * scale;
        const radial = (LABEL_ICON_RADIUS + LABEL_SIDE_GAP) / size;
        ["pin-label", "nearby-label"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          if (${options?.fieldCheck ? "true" : "false"} && layer === "pin-label") {
            map.setLayoutProperty(layer, "text-size", 14);
            return;
          }
          map.setLayoutProperty(layer, "text-size", size);
          map.setLayoutProperty(layer, "text-radial-offset", ["coalesce", ["get", "radial"], radial]);
        });
        if (map.getLayer("selected-label")) map.setLayoutProperty("selected-label", "text-size", size);
      }
      function moveModeOn() {
        return (Number((window.__chrome || {}).movePanel) || 0) > 0;
      }
      function neighborLabelsVisible(show) {
        // Move mode drops the on-map name: "Moving: …" already names the plant (VC47-05).
        if (moveModeOn()) show = false;
        const value = show ? "visible" : "none";
        ["pin-label", "nearby-label"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          if (map.getLayoutProperty(layer, "visibility") !== value) {
            map.setLayoutProperty(layer, "visibility", value);
          }
        });
      }
      function aimSelectedLabel() {
        if (!map.getLayer("selected-label")) return;
        if (map.getLayoutProperty("selected-label", "visibility") !== "none") {
          map.setLayoutProperty("selected-label", "visibility", "none");
        }
        return;
        if (!selectedId || !map.getLayer("selected-label")) return;
        const pin = findPin(selectedId);
        if (!pin) return;
        const point = map.project([pin.longitude, pin.latitude]);
        const size = map.getContainer().getBoundingClientRect();
        const chrome = window.__chrome || {};
        const scale = Math.max(1, Number(chrome.fontScale) || 1);
        const textSize = 16 * scale;
        const chip = chipSize(pin.name, textSize);
        const controlsBottom = Math.max(Number(chrome.toolsTop) || 0, (Number(chrome.titleTop) || 0) + 232);
        const controlsRight = Number(chrome.controlsRight) || 0;
        const cardTop = size.height - (Number(chrome.sheetHeight) || 0);
        const neighbors = neighborOffsets(pin, map.getZoom());
        neighbors.push({ dx: focusedOffset.dx, dy: focusedOffset.dy, r: 24 });
        const place = focusedPinPlacement(
          point.x,
          point.y,
          chip.w,
          chip.h,
          textSize,
          size.width,
          size.height,
          controlsBottom,
          controlsRight,
          cardTop,
          24,
          null,
          neighbors
        );
        const anchored = place && Math.abs(place.x - point.x) < 2 && Math.abs(place.y - point.y) < 2;
        const anchor = anchored ? place.anchor : focusedAnchor;
        map.setLayoutProperty("selected-label", "text-size", textSize);
        map.setLayoutProperty("selected-label", "text-variable-anchor", [anchor]);
      }
      function fieldChipLayout() {
        return {
          "text-field": ["get", "chip"],
          "text-font": LABEL_FONT,
          "text-size": 14,
          "text-max-width": 10,
          "text-anchor": "top",
          "text-offset": ["match", ["get", "chipShift"], 1, ["literal", [2.4, 1.8]], 2, ["literal", [-2.4, 1.8]], ["literal", [0, 1.8]]],
          "text-allow-overlap": false,
          "text-ignore-placement": false,
          "icon-image": "field-chip",
          "icon-text-fit": "both",
          "icon-text-fit-padding": [4, 8, 4, 8],
          "icon-allow-overlap": false,
          "icon-ignore-placement": false
        };
      }
      function labelLayout(overlap, sortKey) {
        const layout = {
          "text-field": ["case", ["==", ["get", "hide"], 1], "", ["get", "name"]],
          "text-font": LABEL_FONT,
          "text-size": 16,
          "text-max-width": ["coalesce", ["get", "maxWidth"], 9],
          "text-line-height": 1.15,
          "text-anchor": ["coalesce", ["get", "anchor"], "left"],
          "text-radial-offset": ["coalesce", ["get", "radial"], (LABEL_ICON_RADIUS + LABEL_SIDE_GAP) / 16],
          "text-justify": "auto",
          "text-allow-overlap": overlap,
          "text-ignore-placement": false,
          // vc56 item 3: a colliding name drops (the pin stays) until you zoom in.
          "text-optional": true,
          "text-padding": 0
        };
        if (sortKey) layout["symbol-sort-key"] = sortKey;
        return layout;
      }
      const labelPaint = {
        "text-color": "#1F1A17",
        "text-halo-color": "#FFFFFF",
        "text-halo-width": 2
      };
      const pinLabelPaint = {
        "text-color": "#1F1A17",
        "text-halo-color": "#FFFFFF",
        "text-halo-width": 2,
        "text-opacity": ["coalesce", ["get", "opacity"], 1]
      };
      let installed = false;
      let spotMergeBound = false;
      const boundLayers = {};
      let lastUser = null;
      let cameraBeforePin = null;
      let restoredView = false;
      function paddingSnapshot() {
        const pad = map.getPadding ? map.getPadding() : {};
        return {
          top: Number(pad.top) || 0,
          right: Number(pad.right) || 0,
          bottom: Number(pad.bottom) || 0,
          left: Number(pad.left) || 0
        };
      }
      function rememberCamera() {
        if (cameraBeforePin) return;
        const center = map.getCenter();
        cameraBeforePin = {
          lng: center.lng,
          lat: center.lat,
          zoom: map.getZoom(),
          bearing: map.getBearing ? map.getBearing() : 0,
          pitch: map.getPitch ? map.getPitch() : 0,
          padding: paddingSnapshot()
        };
      }
      function restoreCamera() {
        const saved = cameraBeforePin;
        cameraBeforePin = null;
        restoredView = true;
        if (!saved) return;
        if (map.stop) map.stop();
        const pad = saved.padding || { top: 0, right: 0, bottom: 0, left: 0 };
        applyPadding(pad);
        noteCamera("restore-view", { zoom: saved.zoom });
        map.jumpTo({
          center: [saved.lng, saved.lat],
          zoom: saved.zoom,
          bearing: saved.bearing,
          pitch: saved.pitch,
          padding: pad
        });
      }
      function mergedSpotSpoken(plantName, numbers) {
        const name = String(plantName || "Plant");
        if (numbers.length <= 1) return name + " spot " + (numbers[0] || 1);
        if (numbers.length === 2) return name + " spots " + numbers[0] + " and " + numbers[1] + ", tap to zoom in";
        let list = "";
        for (let i = 0; i < numbers.length - 1; i += 1) {
          list += (i ? ", " : "") + numbers[i];
        }
        return name + " spots " + list + ", and " + numbers[numbers.length - 1] + ", tap to zoom in";
      }
      function zoomMergedAt(lon, lat) {
        const current = map.getZoom() || 0;
        const ceiling = Math.min(MAX_ZOOM, map.getMaxZoom ? map.getMaxZoom() : MAX_ZOOM);
        if (current >= ceiling - 0.05) {
          post({ type: "log", level: "info", message: "spot-merge list" });
          post({ type: "spot-list" });
          return;
        }
        const nextZoom = Math.min(ceiling, current + 2);
        mergedAtZoom = null;
        post({ type: "log", level: "info", message: "spot-merge zoom " + nextZoom });
        easeCamera({ center: [lon, lat], zoom: nextZoom, duration: 450 }, "spot-merge");
      }
      function mergeSpotPins() {
        if (!spotMode || !map.getSource || !map.getSource("spot-pins") || !map.project) return;
        const zoom = Math.round(map.getZoom() * 1000) / 1000;
        if (zoom === mergedAtZoom) return;
        mergedAtZoom = zoom;
        const spots = [];
        data.pins.forEach(function (pin) {
          if (pin.numbered) spots.push(pin);
        });
        const parent = [];
        for (let i = 0; i < spots.length; i += 1) parent.push(i);
        function find(index) {
          if (parent[index] !== index) parent[index] = find(parent[index]);
          return parent[index];
        }
        function unite(left, right) {
          parent[find(left)] = find(right);
        }
        const points = [];
        spots.forEach(function (pin) {
          points.push(map.project([pin.longitude, pin.latitude]));
        });
        for (let left = 0; left < spots.length; left += 1) {
          for (let right = left + 1; right < spots.length; right += 1) {
            const dx = points[left].x - points[right].x;
            const dy = points[left].y - points[right].y;
            if (Math.sqrt(dx * dx + dy * dy) <= CLUSTER_PX) unite(left, right);
          }
        }
        const buckets = {};
        spots.forEach(function (pin, index) {
          const root = String(find(index));
          if (!buckets[root]) buckets[root] = [];
          buckets[root].push(pin);
        });
        const features = [];
        spotMerged = [];
        Object.keys(buckets).forEach(function (key) {
          const group = buckets[key];
          const spotNos = [];
          group.forEach(function (pin) { spotNos.push(Number(pin.number) || 0); });
          spotNos.sort(function (a, b) { return a - b; });
          let lat = 0;
          let lon = 0;
          let lead = group[0];
          group.forEach(function (pin) {
            lat += pin.latitude;
            lon += pin.longitude;
            if ((pin.radius || 0) >= 36) lead = pin;
          });
          lat /= group.length;
          lon /= group.length;
          const merged = spotNos.length > 1;
          const props = {
            id: lead.id,
            name: lead.name,
            number: spotNos[0],
            label: spotNos.join(" + "),
            color: lead.color || "#A3402A",
            opacity: lead.opacity == null ? 1 : lead.opacity,
            numbered: 1,
            tappable: 1,
            radius: (lead.radius || 0) >= 36 ? 36 : 30,
            strokeWidth: 3,
            stroke: "#FFFFFF",
            zoomIn: merged ? 1 : 0,
            accessLabel: mergedSpotSpoken(lead.name, spotNos),
            latitude: lat,
            longitude: lon
          };
          features.push({
            type: "Feature",
            geometry: { type: "Point", coordinates: [lon, lat] },
            properties: props
          });
          spotMerged.push(props);
        });
        map.getSource("spot-pins").setData({ type: "FeatureCollection", features: features });
        syncPinAccess();
      }
      function pinAccessButton(pin) {
        const name = String(pin.name || "").replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
        const spotNo = Number(pin.number) || 0;
        const spokenRaw = pin.accessLabel
          ? String(pin.accessLabel)
          : (spotNo ? name + " spot " + spotNo : name + " map pin");
        const spoken = spokenRaw.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
        const zoom = pin.zoomIn ? "1" : "0";
        const lon = pin.longitude == null ? "" : String(pin.longitude);
        const lat = pin.latitude == null ? "" : String(pin.latitude);
        return '<button type="button" data-pin="' + pin.id + '" data-spot="' + spotNo + '" data-zoom="' + zoom + '" data-lon="' + lon + '" data-lat="' + lat + '" aria-label="' + spoken + '">' + name + "</button>";
      }
      function syncPinAccess() {
        let host = document.getElementById("pin-access");
        if (!host) {
          host = document.createElement("div");
          host.id = "pin-access";
          host.style.position = "absolute";
          host.style.width = "1px";
          host.style.height = "1px";
          host.style.overflow = "hidden";
          host.style.clip = "rect(0 0 0 0)";
          host.style.pointerEvents = "none";
          document.body.appendChild(host);
          host.addEventListener("click", function (event) {
            const target = event.target;
            const button = target && target.closest ? target.closest("button") : null;
            if (!button) return;
            const id = button.getAttribute("data-pin");
            const spot = Number(button.getAttribute("data-spot"));
            if (!id) return;
            if (button.getAttribute("data-zoom") === "1") {
              const lon = Number(button.getAttribute("data-lon"));
              const lat = Number(button.getAttribute("data-lat"));
              if (Number.isFinite(lon) && Number.isFinite(lat)) zoomMergedAt(lon, lat);
              return;
            }
            rememberCamera();
            post({ type: "log", level: "info", message: "pin-tap " + id });
            post({ type: "select", id: id, spot: spot || null });
          });
        }
        const rows = spotMode && spotMerged.length
          ? spotMerged
          : data.pins.filter(function (pin) { return pin.tappable !== false; });
        const next = rows.map(pinAccessButton).join("");
        if (host.innerHTML !== next) host.innerHTML = next;
      }
      function install() {
        // isStyleLoaded() also waits for every tile; a hanging tile must not keep the pins off (VC49-05).
        if (installed || !(map.isStyleLoaded() || styleParsed)) return;
        let iconsOk = true;
        ["leaf", "cactus", "flower"].forEach(function (kind) {
          if (!iconBitmaps[kind]) {
            iconsOk = false;
            return;
          }
          try {
            if (!map.hasImage(kind)) map.addImage(kind, iconBitmaps[kind], { pixelRatio: 2 });
          } catch (err) {
            iconsOk = false;
            report("icon " + kind + " " + (err && err.message ? err.message : err));
          }
        });
        if (!iconsOk) post({ type: "milestone", name: "icons-skipped" });
        const contextPins = [];
        const plantPins = [];
        data.pins.forEach(function (pin) {
          if (spotMode && pin.numbered) plantPins.push(pin);
          else contextPins.push(pin);
        });
        plantFeatures = contextPins.map(toFeature);
        map.addSource("plants", {
          type: "geojson",
          data: { type: "FeatureCollection", features: plantFeatures },
          cluster: true,
          clusterRadius: CLUSTER_PX,
          clusterMaxZoom: ${options?.fieldCheck ? 15 : "MAX_ZOOM"},
          maxzoom: MAX_ZOOM + 1
        });
        if (spotMode) {
          map.addSource("spot-pins", {
            type: "geojson",
            data: { type: "FeatureCollection", features: plantPins.map(toFeature) },
            cluster: false
          });
        }
        map.addSource("nearby", { type: "geojson", data: emptyCollection() });
        map.addSource("close", { type: "geojson", data: emptyCollection() });
        map.addSource("selected", { type: "geojson", data: emptyCollection() });
        map.addSource("user", { type: "geojson", data: emptyCollection() });
        map.addLayer({
          id: "clusters",
          type: "circle",
          source: "plants",
          filter: ["has", "point_count"],
          paint: {
            "circle-color": spotMode ? "#EADBC2" : "#2F5D3A",
            "circle-opacity": spotMode ? 0.35 : 1,
            "circle-radius": 22,
            "circle-stroke-width": spotMode ? 1 : 3,
            "circle-stroke-color": spotMode ? "#1F1A17" : "#FFFFFF",
            "circle-stroke-opacity": spotMode ? 0.35 : 1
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
            "text-size": 18,
            "text-allow-overlap": true
          },
          paint: {
            "text-color": spotMode ? "#6A5344" : "#FFFFFF",
            "text-opacity": spotMode ? 0.35 : 1
          }
        });
        map.addLayer({
          id: "pin-body",
          type: "circle",
          source: "plants",
          filter: ["!", ["has", "point_count"]],
          paint: {
            "circle-color": ["coalesce", ["get", "color"], "#2F5D3A"],
            "circle-opacity": ["coalesce", ["get", "opacity"], 1],
            "circle-radius": ["coalesce", ["to-number", ["get", "radius"]], 24],
            "circle-stroke-width": ["coalesce", ["to-number", ["get", "strokeWidth"]], 3],
            "circle-stroke-color": ["coalesce", ["get", "stroke"], "#FFFFFF"],
            "circle-stroke-opacity": ["coalesce", ["get", "opacity"], 1]
          }
        });
        if (iconsOk) {
          map.addLayer({
            id: "pin-icon",
            type: "symbol",
            source: "plants",
            filter: spotMode ? ["==", ["get", "numbered"], 1] : ["all", ["!", ["has", "point_count"]], ["!=", ["get", "numbered"], 1]],
            layout: {
              "icon-image": ["get", "icon"],
              "icon-size": 1,
              "icon-allow-overlap": true,
              "icon-ignore-placement": false
            },
            paint: { "icon-opacity": ["coalesce", ["get", "opacity"], 1] }
          });
        }
        map.addLayer({
          id: "pin-number",
          type: "symbol",
          source: "plants",
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "numbered"], 1]],
          layout: {
            "text-field": ["coalesce", ["get", "label"], ["to-string", ["get", "number"]]],
            "text-font": LABEL_FONT,
            "text-size": 20,
            "text-allow-overlap": true,
            "text-ignore-placement": true
          },
          paint: { "text-color": "#FFFFFF" }
        });
        map.addLayer({
          id: "pin-checked-badge",
          type: "circle",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "checked"], 1]],
          paint: {
            "circle-radius": 14,
            "circle-color": "#2F5D3A",
            "circle-stroke-width": 2,
            "circle-stroke-color": "#FFFFFF",
            "circle-translate": [26, -26]
          }
        });
        map.addLayer({
          id: "pin-checked",
          type: "symbol",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "checked"], 1]],
          layout: {
            "text-field": "✓",
            // A served font: with none set MapLibre asks for a stack the glyph server
            // 404s, and the plants tiles holding the spot fail to draw (VC53-03).
            "text-font": LABEL_FONT,
            "text-size": 16,
            "text-offset": [1.6, -1.6],
            "text-allow-overlap": true,
            "text-ignore-placement": true
          },
          paint: { "text-color": "#FFFFFF", "text-halo-color": "#2F5D3A", "text-halo-width": 3 }
        });
        map.addLayer({
          id: "pin-wait-badge",
          type: "circle",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "waiting"], 1]],
          paint: {
            "circle-radius": 12,
            "circle-color": "#1F1A17",
            "circle-translate": [18, -18]
          }
        });
        // The clock is drawn, not text: no served font has "◷", and an unserved
        // font stack fails the plants tiles under it (VC53-03).
        if (addWaitClockImage()) {
          map.addLayer({
            id: "pin-wait-mark",
            type: "symbol",
            source: "plants",
            minzoom: LABEL_ZOOM,
            filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "waiting"], 1]],
            layout: {
              "icon-image": "wait-clock",
              "icon-offset": [18, -18],
              "icon-allow-overlap": true,
              "icon-ignore-placement": true
            }
          });
        }
        map.addLayer({
          id: "pin-waiting",
          type: "symbol",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["all", ["!", ["has", "point_count"]], ["==", ["get", "waiting"], 1]],
          layout: {
            "text-field": "Waiting to save",
            "text-font": LABEL_FONT,
            "text-size": 14,
            "text-anchor": "top",
            "text-offset": ["match", ["get", "chipShift"], 1, ["literal", [2.4, 3.4]], 2, ["literal", [-2.4, 3.4]], ["literal", [0, 3.4]]],
            "text-allow-overlap": true,
            "text-ignore-placement": true,
            "icon-image": "field-chip",
            "icon-text-fit": "both",
            "icon-text-fit-padding": [4, 8, 4, 8],
            "icon-allow-overlap": true
          },
          paint: { "text-color": "#1F1A17", "text-halo-color": "#FFFFFF", "text-halo-width": 2 }
        });
        map.addLayer({
          id: "pin-label",
          type: "symbol",
          source: "plants",
          minzoom: LABEL_ZOOM,
          filter: ["!", ["has", "point_count"]],
          layout: ${options?.fieldCheck ? "fieldChipLayout()" : "labelLayout(false)"},
          paint: pinLabelPaint
        });
        map.addLayer({
          id: "nearby-body",
          type: "circle",
          source: "nearby",
          paint: {
            "circle-color": "#2F5D3A",
            "circle-radius": 24,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#FFFFFF"
          }
        });
        if (iconsOk) {
          map.addLayer({
            id: "nearby-icon",
            type: "symbol",
            source: "nearby",
            layout: {
              "icon-image": ["get", "icon"],
              "icon-size": 1,
              "icon-allow-overlap": true,
              "icon-ignore-placement": false
            }
          });
        }
        map.addLayer({
          id: "nearby-label",
          type: "symbol",
          source: "nearby",
          minzoom: LABEL_ZOOM,
          layout: labelLayout(false),
          paint: labelPaint
        });
        map.addLayer({
          id: "close-cluster",
          type: "circle",
          source: "close",
          paint: {
            "circle-color": "#2F5D3A",
            "circle-radius": 22,
            "circle-stroke-width": 3,
            "circle-stroke-color": "#FFFFFF",
            "circle-translate": [CLOSE_OFFSET, -CLOSE_OFFSET],
            "circle-translate-anchor": "viewport"
          }
        });
        map.addLayer({
          id: "close-count",
          type: "symbol",
          source: "close",
          layout: {
            "text-field": ["to-string", ["get", "count"]],
            "text-font": LABEL_FONT,
            "text-size": 18,
            "text-offset": [CLOSE_OFFSET / 20, -CLOSE_OFFSET / 20],
            "text-allow-overlap": true,
            "text-ignore-placement": true
          },
          paint: { "text-color": "#FFFFFF" }
        });
        map.addLayer({
          id: "user-halo",
          type: "circle",
          source: "user",
          paint: {
            "circle-radius": 20,
            "circle-color": "#1E5A85",
            "circle-opacity": 0.25
          }
        });
        map.addLayer({
          id: "user-dot",
          type: "circle",
          source: "user",
          paint: {
            "circle-radius": 9,
            "circle-color": "#1E5A85",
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
        if (iconsOk) {
          map.addLayer({
            id: "selected-icon",
            type: "symbol",
            source: "selected",
            layout: {
              "icon-image": ["get", "icon"],
              "icon-size": 1.25,
              "icon-allow-overlap": true,
              "icon-ignore-placement": false,
              "symbol-sort-key": 1000
            }
          });
        }
        if (spotMode && map.getSource("spot-pins")) {
          map.addLayer({
            id: "spot-pin-body",
            type: "circle",
            source: "spot-pins",
            paint: {
              "circle-color": ["coalesce", ["get", "color"], "#A3402A"],
              "circle-opacity": ["coalesce", ["get", "opacity"], 1],
              "circle-radius": ["coalesce", ["to-number", ["get", "radius"]], 30],
              "circle-stroke-width": ["coalesce", ["to-number", ["get", "strokeWidth"]], 3],
              "circle-stroke-color": ["coalesce", ["get", "stroke"], "#FFFFFF"]
            }
          });
          map.addLayer({
            id: "spot-pin-number",
            type: "symbol",
            source: "spot-pins",
            layout: {
              "text-field": ["coalesce", ["get", "label"], ["to-string", ["get", "number"]]],
              "text-font": LABEL_FONT,
              "text-size": 18,
              "text-allow-overlap": true,
              "text-ignore-placement": true
            },
            paint: { "text-color": "#FFFFFF", "text-opacity": ["coalesce", ["get", "opacity"], 1] }
          });
          if (!spotMergeBound) {
            spotMergeBound = true;
            map.on("moveend", function () { if (spotMode) mergeSpotPins(); });
          }
        }
        addLabelChip();
        map.addLayer({
          id: "selected-label",
          type: "symbol",
          source: "selected",
          layout: selectedLabelLayout(),
          paint: {
            "text-color": "#1F1A17",
            "text-halo-width": 0
          }
        });
        installed = true;
        applyFontScale();
        syncPinAccess();
        raiseSelected();
        post({ type: "milestone", name: "sources-added" });
        ["clusters", "cluster-count", "close-cluster", "close-count", "pin-body", "pin-icon", "pin-number", "pin-label", "nearby-body", "nearby-icon", "nearby-label", "selected-body", "selected-icon", "selected-label", "spot-pin-body", "spot-pin-number"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          if (spotMode && (layer === "clusters" || layer === "cluster-count")) return;
          // setPins reinstalls the layers. Delegated handlers stay bound by id.
          if (boundLayers[layer]) return;
          boundLayers[layer] = true;
          map.on("click", layer, function (event) {
            if (spotMode && (layer === "clusters" || layer === "cluster-count")) return;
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
        let fallback = null;
        let match = null;
        data.pins.forEach(function (item) {
          if (item.id !== id) return;
          if (!fallback) fallback = item;
          if (selectedSpot && Number(item.number) === Number(selectedSpot)) match = item;
        });
        return match || fallback;
      }
      function raiseSelected() {
        ["selected-ring", "selected-body", "selected-icon", "selected-label"].forEach(function (layer) {
          if (map.getLayer(layer)) map.moveLayer(layer);
        });
        // Place neighbor names after the icons so collision can move them off a pin.
        ["pin-label", "nearby-label"].forEach(function (layer) {
          if (map.getLayer(layer)) map.moveLayer(layer);
        });
        // Selected-plant pins stay above other plants' faded clusters.
        ["spot-pin-body", "spot-pin-number"].forEach(function (layer) {
          if (map.getLayer(layer)) map.moveLayer(layer);
        });
      }
      function splitPins(selected, zoom) {
        const far = [];
        const close = [];
        const origin = selected ? findPin(selected) : null;
        const tooClose = origin ? overlapMeters(zoom || MAX_ZOOM, origin.latitude) : 0;
        data.pins.forEach(function (pin) {
          if (spotMode && pin.numbered) return;
          if (origin && pin.id === origin.id) return;
          if (origin && metersBetween(origin, pin) <= tooClose) close.push(pin);
          else far.push(toFeature(pin));
        });
        return { far: { type: "FeatureCollection", features: far }, close: close };
      }
      function showSelected(id, zoom) {
        selectedId = id || null;
        neighborLabelsVisible(!selectedId);
        const source = map.getSource("selected");
        const plants = map.getSource("plants");
        const closeSource = map.getSource("close");
        if (!source || !plants) return;
        const pin = selectedId ? findPin(selectedId) : null;
        const split = splitPins(selectedId, zoom);
        source.setData(pin ? { type: "FeatureCollection", features: [toFeature(pin)] } : emptyCollection());
        labeledFar = split.far.features;
        const plan = closeNeighborPlan(split.close.length);
        if (plan === "offset-pin" && pin) {
          const other = split.close[0];
          labeledNearby = [{
            type: "Feature",
            geometry: { type: "Point", coordinates: offsetLonLat(pin, zoom || MAX_ZOOM, focusedOffset.dx, focusedOffset.dy) },
            properties: { id: other.id, name: other.name, icon: iconName(other.glyph) }
          }];
        } else {
          labeledNearby = [];
        }
        aimNeighborLabels();
        if (closeSource) {
          closeSource.setData(plan === "badge" && pin ? {
            type: "FeatureCollection",
            features: [{
              type: "Feature",
              geometry: { type: "Point", coordinates: [pin.longitude, pin.latitude] },
              properties: {
                count: split.close.length,
                ids: split.close.map(function (item) { return item.id; }).join(","),
                spots: split.close.map(function (item) { return item.id + ":" + (item.number || 1); }).join(",")
              }
            }]
          } : emptyCollection());
        }
        const hide = ["!=", ["get", "id"], selectedId || ""];
        ["pin-body", "pin-icon", "pin-label"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          map.setFilter(layer, ["all", ["!", ["has", "point_count"]], hide]);
        });
        raiseSelected();
      }
      function offsetLonLat(origin, zoom, dx, dy) {
        const scale = 156543.03392 * Math.cos(origin.latitude * Math.PI / 180) / Math.pow(2, (zoom || MAX_ZOOM) + 1);
        const east = (dx == null ? focusedOffset.dx : dx) * scale;
        const north = -((dy == null ? focusedOffset.dy : dy) * scale);
        const latRad = origin.latitude * Math.PI / 180;
        return [
          origin.longitude + east / (111320 * Math.cos(latRad)),
          origin.latitude + north / 111320
        ];
      }
      function sameCoordinates(leaves) {
        const origin = leaves[0].geometry && leaves[0].geometry.coordinates;
        if (!origin) return false;
        for (let i = 1; i < leaves.length; i += 1) {
          const coords = leaves[i].geometry && leaves[i].geometry.coordinates;
          if (!coords || coords[0] !== origin[0] || coords[1] !== origin[1]) return false;
        }
        return true;
      }
      function openCluster(feature) {
        const source = map.getSource("plants");
        const rawId = feature.properties && feature.properties.cluster_id;
        const clusterId = typeof rawId === "string" ? Number(rawId) : rawId;
        if (!source || clusterId == null || !source.getClusterLeaves || !source.getClusterExpansionZoom) return;
        // MapLibre 5 returns a Promise. A callback is ignored, so the tap did nothing.
        Promise.all([
          source.getClusterLeaves(clusterId, 100, 0),
          source.getClusterExpansionZoom(clusterId)
        ]).then(function (result) {
          const leaves = result[0];
          const expansionZoom = Number(result[1]);
          if (!leaves || !leaves.length || !Number.isFinite(expansionZoom)) {
            report("cluster");
            return;
          }
          const ids = [];
          leaves.forEach(function (leaf) {
            const id = leaf.properties && leaf.properties.id;
            if (id && ids.indexOf(id) < 0) ids.push(id);
          });
          const current = map.getZoom();
          const maxZoom = map.getMaxZoom();
          // Supercluster returns clusterMaxZoom + 1 when the points never separate.
          // A camera just under a whole zoom, such as 11.964 under 12, can still split.
          const ceiling = Math.min(maxZoom, MAX_ZOOM);
          if (expansionZoom > ceiling || sameCoordinates(leaves)) {
            const spots = leaves.map(function (leaf) {
              const props = leaf.properties || {};
              return { id: String(props.id), number: Number(props.number) || 1 };
            });
            post({ type: "log", level: "info", message: "cluster-tap list " + ids.length });
            post({ type: "cluster", ids: ids, spots: spots });
            return;
          }
          const center = feature.geometry && feature.geometry.coordinates;
          const nextZoom = Math.min(maxZoom, Math.max(expansionZoom, current + 1));
          post({ type: "log", level: "info", message: "cluster-tap zoom " + nextZoom });
          tapCamera({
            center: center,
            zoom: nextZoom,
            duration: 450
          }, "cluster");
        }).catch(function (err) {
          report(err && err.message ? err.message : err);
        });
      }
      let lastTap = 0;
      let lastTapPoint = null;
      let touchStart = null;
      let fieldCheckOn = false;
      let plantFeatures = [];
      let reduceMotionOn = false;
      let holdTimer = null;
      let holdPoint = null;
      let holdHit = null;
      let holdStarted = 0;
      let heldPin = false;
      function handleTap(point) {
        const now = Date.now();
        // A tap fires both touchend and click. Drop only that repeat (same
        // place), not a quick tap somewhere else right after a zoom (VC49-01).
        if (now - lastTap < 450 && lastTapPoint && Math.abs(point.x - lastTapPoint.x) < 24 && Math.abs(point.y - lastTapPoint.y) < 24) return;
        lastTapPoint = { x: point.x, y: point.y };
        const closeLayers = ["close-cluster", "close-count"].filter(function (layer) { return map.getLayer(layer); });
        const closeHits = closeLayers.length ? map.queryRenderedFeatures(point, { layers: closeLayers }) : [];
        if (closeHits.length) {
          const rawIds = closeHits[0].properties && closeHits[0].properties.ids;
          const ids = String(rawIds || "").split(",").filter(Boolean);
          if (ids.length) {
            lastTap = now;
            const spots = String((closeHits[0].properties && closeHits[0].properties.spots) || "").split(",").filter(Boolean).map(function (entry) {
              const cut = entry.lastIndexOf(":");
              return { id: entry.slice(0, cut), number: Number(entry.slice(cut + 1)) || 1 };
            });
            post({ type: "log", level: "info", message: "cluster-tap list " + ids.length });
            post({ type: "cluster", ids: ids, spots: spots });
            return;
          }
        }
        if (!spotMode) {
          const clusters = map.queryRenderedFeatures(point, { layers: ["clusters", "cluster-count"] });
          if (clusters.length) {
            lastTap = now;
            openCluster(clusters[0]);
            return;
          }
        }
        const spotLayers = ["spot-pin-body", "spot-pin-number"].filter(function (layer) { return map.getLayer(layer); });
        if (spotLayers.length) {
          const spotHits = map.queryRenderedFeatures(point, { layers: spotLayers });
          if (spotHits.length) {
            lastTap = now;
            const feature = spotHits[0];
            const props = feature.properties || {};
            const zoomFlag = props.zoomIn === 1 || props.zoomIn === "1";
            const coords = feature.geometry && feature.geometry.coordinates;
            if (zoomFlag && coords) {
              zoomMergedAt(coords[0], coords[1]);
              return;
            }
            if (props.tappable === 0 || props.tappable === "0") return;
            if (props.id) {
              rememberCamera();
              post({ type: "log", level: "info", message: "pin-tap " + props.id });
              post({ type: "select", id: props.id, spot: props.number || null });
            }
            return;
          }
        }
        const pins = map.queryRenderedFeatures(point, {
          layers: ["pin-body", "pin-icon", "pin-label", "nearby-body", "nearby-icon", "nearby-label", "selected-body", "selected-icon", "selected-label"]
        });
        const ids = [];
        let spot = null;
        pins.forEach(function (feature) {
          const props = feature.properties || {};
          if (props.tappable === 0) return;
          const id = props.id;
          if (id && ids.indexOf(id) < 0) {
            ids.push(id);
            if (spot == null) spot = props.number;
          }
        });
        if (!ids.length) return;
        lastTap = now;
        if (ids.length > 1) {
          // Plan from where the hit pins are, not from which labels the
          // finger touched: big text makes labels overlap (vc48 ui13).
          const points = [];
          pins.forEach(function (feature) {
            const props = feature.properties || {};
            if (props.tappable === 0) return;
            const coords = feature.geometry && feature.geometry.coordinates;
            if (!coords) return;
            const key = String(props.id) + ":" + String(props.number || 1);
            if (points.some(function (p) { return p.key === key; })) return;
            points.push({ key: key, id: String(props.id), number: Number(props.number) || 1, longitude: Number(coords[0]), latitude: Number(coords[1]) });
          });
          const plan = pinGroupTapPlan(points, { zoom: map.getZoom(), ceiling: Math.min(map.getMaxZoom(), MAX_ZOOM) });
          if (plan.action === "zoom") {
            post({ type: "log", level: "info", message: "pin-group zoom " + plan.zoom });
            tapCamera({ center: plan.center, zoom: plan.zoom, duration: reduceMotionOn ? 0 : 450 }, "cluster");
            return;
          }
          post({ type: "log", level: "info", message: "cluster-tap list " + ids.length });
          post({ type: "cluster", ids: ids, spots: points.map(function (p) { return { id: p.id, number: p.number }; }) });
        } else {
          rememberCamera();
          post({ type: "log", level: "info", message: "pin-tap " + ids[0] });
          post({ type: "select", id: ids[0], spot: spot || null });
        }
      }
      function fingerCount(event) {
        const touches = event.originalEvent && event.originalEvent.touches;
        if (touches && touches.length) return touches.length;
        return 1;
      }
      function pinAt(point) {
        if (!point || !map.project) return null;
        let best = null;
        let bestDistance = 31;
        data.pins.forEach(function (pin) {
          if (pin.tappable === false) return;
          const projected = map.project([pin.longitude, pin.latitude]);
          const dx = projected.x - point.x;
          const dy = projected.y - point.y;
          const distance = Math.sqrt(dx * dx + dy * dy);
          if (distance <= 30 && distance < bestDistance) {
            bestDistance = distance;
            best = { id: pin.id, spot: pin.number || null, x: projected.x, y: projected.y };
          }
        });
        return best;
      }
      function paintHold(progress) {
        let ring = document.getElementById("hold-ring");
        if (!holdPoint) {
          if (ring) ring.remove();
          return;
        }
        if (!ring) {
          ring = document.createElement("div");
          ring.id = "hold-ring";
          ring.style.position = "absolute";
          ring.style.borderRadius = "999px";
          ring.style.pointerEvents = "none";
          ring.style.boxSizing = "border-box";
          ring.style.border = "4px solid #1E5A85";
          document.body.appendChild(ring);
        }
        const scale = reduceMotionOn ? 1 : 1 + 0.15 * progress;
        const size = 60 * scale;
        ring.style.width = size + "px";
        ring.style.height = size + "px";
        ring.style.setProperty("left", (holdPoint.x - size / 2) + "px");
        ring.style.setProperty("top", (holdPoint.y - size / 2) + "px");
        ring.style.background = "transparent";
        ring.style.opacity = String(0.35 + 0.65 * Math.max(0, Math.min(1, progress)));
      }
      function clearHold() {
        if (holdTimer) clearInterval(holdTimer);
        holdTimer = null;
        holdPoint = null;
        holdHit = null;
        paintHold(0);
        if (map.dragPan && map.dragPan.enable) map.dragPan.enable();
      }
      map.on("touchstart", function (event) {
        lastTouchAt = Date.now();
        touchStart = event.point ? { x: event.point.x, y: event.point.y } : null;
        heldPin = false;
        clearHold();
        if (!fieldCheckOn || !touchStart || fingerCount(event) !== 1) return;
        const hit = pinAt(touchStart);
        if (!hit) return;
        holdPoint = { x: touchStart.x, y: touchStart.y };
        holdHit = hit;
        holdStarted = Date.now();
        if (map.dragPan && map.dragPan.disable) map.dragPan.disable();
        paintHold(0);
        holdTimer = setInterval(function () {
          if (!holdPoint) return;
          const progress = Math.min(1, (Date.now() - holdStarted) / 500);
          paintHold(progress);
          if (progress < 1 || heldPin) return;
          heldPin = true;
          clearInterval(holdTimer);
          holdTimer = null;
          post({ type: "pin-hold", id: holdHit.id, spot: holdHit.spot || null });
        }, 50);
      });
      map.on("touchmove", function (event) {
        if (!holdPoint || !event.point || heldPin) return;
        const fingers = fingerCount(event);
        const dx = event.point.x - holdPoint.x;
        const dy = event.point.y - holdPoint.y;
        if (fingers >= 2 || dx * dx + dy * dy > 100) {
          clearHold();
        }
      });
      map.on("touchend", function (event) {
        const wasHold = heldPin;
        clearHold();
        if (!touchStart || !event.point) return;
        const dx = event.point.x - touchStart.x;
        const dy = event.point.y - touchStart.y;
        touchStart = null;
        if (wasHold) return;
        if (dx * dx + dy * dy > 64) return;
        handleTap(event.point);
      });
      window.setFieldMarks = function (marks) {
        // Keep the marks first: the app sends them on "ready", which can come before
        // the plants source exists; install() then builds the features with them.
        const byKey = {};
        (marks || []).forEach(function (mark) {
          byKey[String(mark.id) + ":" + String(mark.number || 1)] = mark;
        });
        fieldMarkMap = byKey;
        applyFieldMarks(plantFeatures);
        applyFieldMarks(labeledFar);
        applyFieldMarks(labeledNearby);
        applyFieldMarks(lastPlantsFar);
        const source = map.getSource ? map.getSource("plants") : null;
        if (!source || !source.setData || !plantFeatures) return;
        source.setData({ type: "FeatureCollection", features: lastPlantsFar || plantFeatures });
      };
      // Pins change in the open page. The WebView is never reloaded for a moved
      // or queued pin, or for a highlight change such as "Show all plants".
      // A reload needs the network for the style and tiles (VC47-01, VC47-02).
      window.setPins = function (next) {
        if (!Array.isArray(next)) return;
        data.pins = next;
        spotMode = data.pins.some(function (pin) { return pin.numbered; });
        spotMerged = [];
        mergedAtZoom = null;
        labeledFar = data.pins.filter(function (pin) { return !(spotMode && pin.numbered); }).map(toFeature);
        labeledNearby = [];
        cullReject = {};
        window.__farAnchorKey = "";
        window.__nearAnchorKey = "";
        if (!installed) {
          post({ type: "milestone", name: "pins-updated" });
          return;
        }
        const owned = ["plants", "spot-pins", "nearby", "close", "selected", "user"];
        const style = map.getStyle ? map.getStyle() : null;
        ((style && style.layers) || []).slice().reverse().forEach(function (layer) {
          if (layer && owned.indexOf(layer.source) >= 0 && map.getLayer(layer.id)) map.removeLayer(layer.id);
        });
        owned.forEach(function (id) {
          if (map.getSource(id)) map.removeSource(id);
        });
        installed = false;
        install();
        if (lastUser && map.getSource("user")) {
          map.getSource("user").setData({
            type: "FeatureCollection",
            features: [{ type: "Feature", geometry: { type: "Point", coordinates: lastUser }, properties: {} }]
          });
        }
        if (selectedId) showSelected(selectedId);
        if (spotMode) mergeSpotPins();
        neighborLabelsVisible(!selectedId);
        commitLabels();
        post({ type: "milestone", name: "pins-updated" });
      };
      window.setFieldCheck = function (on, calm) {
        fieldCheckOn = !!on;
        reduceMotionOn = !!calm;
        if (!map) return;
        if (fieldCheckOn) {
          if (map.dragRotate && map.dragRotate.disable) map.dragRotate.disable();
          if (map.touchZoomRotate && map.touchZoomRotate.disableRotation) map.touchZoomRotate.disableRotation();
          map.setBearing(0);
        } else if (map.dragRotate && map.dragRotate.enable) {
          map.dragRotate.enable();
          if (map.touchZoomRotate && map.touchZoomRotate.enableRotation) map.touchZoomRotate.enableRotation();
        }
      };
      window.setUserLocation = function (lat, lon) {
        if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
        lastUser = [lon, lat];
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
        flyCamera({ center: [lon, lat], zoom: Math.max(map.getZoom(), 16) }, "center-on-me");
      };
      window.setSelected = function (id, center, spot) {
        selectedSpot = spot == null || spot === "" ? null : Number(spot);
        if (!id) {
          selectedSpot = null;
          showSelected(null);
          pinFocused = false;
          restoreCamera();
          return;
        }
        rememberCamera();
        showSelected(id);
        const pin = findPin(id);
        if (!pin) return;
        pinFocused = true;
        frameNeighbors(pin);
      };
      window.clearSpotZoom = function () {
        if (map.setMinZoom) map.setMinZoom(null);
      };
      function focusOneSpot(lon, lat, reduceMotion) {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
        const duration = reduceMotion ? 0 : 400;
        mergedAtZoom = null;
        easeCamera({ center: [lon, lat], zoom: 18, duration: duration }, "spot-one");
      }
      window.focusOneSpot = focusOneSpot;
      // Field check: put a spot in the middle of the visible map (below the
      // buttons, above the panel and the credits) at the zoom the admin is
      // using, so overlapping pins stay apart (VC50-04, VC50-05).
      window.centerSpot = function (lon, lat, reduceMotion) {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) return;
        mergedAtZoom = null;
        easeCamera({ center: [lon, lat], zoom: map.getZoom(), duration: reduceMotion ? 0 : 350 }, "spot-center");
      };
      window.focusSpots = function (plantId, topPad, bottomPad) {
        selectedSpot = null;
        if (!plantId) {
          window.clearSpotZoom();
          return;
        }
        showSelected(null);
        pinFocused = false;
        const matches = [];
        data.pins.forEach(function (pin) {
          if (pin.id === plantId) matches.push(pin);
        });
        if (!matches.length) return;
        const bounds = new maplibregl.LngLatBounds();
        matches.forEach(function (pin) {
          bounds.extend([pin.longitude, pin.latitude]);
        });
        const top = Math.max(0, Math.round(Number(topPad) || 0));
        const bottom = Math.max(0, Math.round(Number(bottomPad) || 0));
        const pad = { top: top, right: 64, bottom: bottom, left: 16 };
        applyPadding(pad);
        let fitted = null;
        if (map.cameraForBounds) {
          const camera = map.cameraForBounds(bounds, { padding: pad, maxZoom: 17 });
          fitted = camera && camera.zoom;
        }
        const capZoomOut = fitted != null && fitted >= SPOT_MIN_ZOOM;
        if (capZoomOut && map.setMinZoom) map.setMinZoom(SPOT_MIN_ZOOM);
        const fitOptions = { padding: pad, duration: 0, maxZoom: 17, linear: true };
        if (capZoomOut) fitOptions.minZoom = SPOT_MIN_ZOOM;
        noteCamera("spot-set", { maxZoom: 17, minZoom: capZoomOut ? SPOT_MIN_ZOOM : 0 });
        mergedAtZoom = null;
        map.fitBounds(bounds, fitOptions);
        mergeSpotPins();
        if (typeof placeAttribution === "function") placeAttribution(window.__chrome || {});
      };
      map.on("error", function (event) {
        const err = event && event.error;
        const text = String(err && err.message ? err.message : "map error");
        report(text);
        if (!window.__mapLoadedPosted && /webgl|failed to initialize|Failed to load style|Failed to fetch|network error|offline/i.test(text)) {
          fail(text, true);
          return;
        }
        noteTileGap(text);
      });
      window.addEventListener("offline", function () {
        // A fully loaded map is not missing anything just because the phone went offline (VC52-03).
        if (map.areTilesLoaded && map.areTilesLoaded() && erroredTileCount() === 0) return;
        noteTileGap("offline");
      });
      window.addEventListener("online", function () {
        if (map && map.triggerRepaint) map.triggerRepaint();
        noteTileGapReady();
      });
      let announced = false;
      let didFit = false;
      let styleParsed = false;
      function fit() {
        if (didFit) return;
        try {
          map.resize();
          cameraPadding();
          if (!bounds.isEmpty()) {
            fitCamera(bounds, { maxZoom: 17, duration: 0 }, "initial");
          }
          didFit = true;
        } catch (err) {
          /* The style can still be loading. The next attempt fits the pins. */
        }
      }
      function finishSetup() {
        try { install(); } catch (err) { report(err && err.message ? err.message : err); }
        fit();
        if (!announced) {
          announced = true;
          post({ type: "ready" });
        }
      }
      function markLoaded(via) {
        if (window.__mapLoadedPosted) return;
        window.__mapLoadedPosted = true;
        post({ type: "map-loaded", message: "map-loaded via " + via });
        // VC54-08: look at the canvas as soon as the map has loaded, not at the next
        // heartbeat, so a dead first buffer is cured before the resident notices.
        setTimeout(function () { checkPaint(true); }, 0);
      }
      function announce() {
        prepareIcons().then(finishSetup).catch(function (err) {
          report(err && err.message ? err.message : err);
          finishSetup();
        });
      }
      let cullCamera = "";
      let cullPass = 0;
      let cullMiss = {};
      function cameraStamp() {
        const center = map.getCenter();
        const chrome = window.__chrome || {};
        const rects = chrome.controlRects || [];
        const mark = rects.map(function (rect) {
          return (Number(rect.left) || 0) + "," + (Number(rect.top) || 0) + "," + (Number(rect.right) || 0) + "," + (Number(rect.bottom) || 0);
        }).join(";");
        return center.lng.toFixed(5) + "," + center.lat.toFixed(5) + "," + map.getZoom().toFixed(2) + "," + (chrome.sheetHeight || 0) + "," + (chrome.fontScale || 1) + "," + mark;
      }
      function scanBadLabels() {
        const bad = {};
        const prior = JSON.parse(JSON.stringify(cullReject));
        const size = map.getContainer().getBoundingClientRect();
        const layers = ["pin-label", "nearby-label"].filter(function (layer) { return map.getLayer(layer); });
        if (!layers.length || !(size.width > 0)) return bad;
        function note(feature, reason) {
          const id = feature.properties && feature.properties.id;
          if (!id) return;
          bad[id] = true;
          const key = placeKey(feature.properties.anchor, feature.properties.maxWidth, feature.properties.radial);
          if (!cullReject[id]) cullReject[id] = {};
          if (prior[id] && prior[id][key]) cullReject[id].__all = true;
          cullReject[id][key] = reason;
        }
        for (let y = 0; y < size.height; y += 3) {
          [1, size.width - 2].forEach(function (x) {
            map.queryRenderedFeatures([x, y], { layers: layers }).forEach(function (feature) { note(feature, "edge"); });
          });
        }
        for (let x = 0; x < size.width; x += 3) {
          map.queryRenderedFeatures([x, 1], { layers: layers }).forEach(function (feature) { note(feature, "edge"); });
        }
        const sheet = Number(window.__chrome && window.__chrome.sheetHeight) || 0;
        const cardTop = size.height - sheet;
        const bandTop = sheet > 0 ? cardTop - 24 : size.height;
        for (let y = bandTop; y < size.height; y += 4) {
          for (let x = 0; x < size.width; x += 8) {
            map.queryRenderedFeatures([x, y], { layers: layers }).forEach(function (feature) { note(feature, "card"); });
          }
        }
        ["pin-body", "nearby-body", "selected-body"].forEach(function (layer) {
          if (!map.getLayer(layer)) return;
          const radius = layer === "selected-body" ? 24 : 18;
          map.queryRenderedFeatures({ layers: [layer] }).forEach(function (feature) {
            const coords = feature.geometry && feature.geometry.coordinates;
            const pinId = feature.properties && feature.properties.id;
            if (!coords || !pinId) return;
            const point = map.project(coords);
            for (let dy = -radius; dy <= radius; dy += 4) {
              for (let dx = -radius; dx <= radius; dx += 4) {
                if (dx * dx + dy * dy > radius * radius) continue;
                map.queryRenderedFeatures([point.x + dx, point.y + dy], { layers: layers }).forEach(function (hit) {
                  const id = hit.properties && hit.properties.id;
                  if (id && id !== pinId) note(hit, "pin:" + pinId);
                });
              }
            }
          });
        });
        ["plants", "nearby"].forEach(function (sourceId) {
          const source = map.getSource(sourceId);
          const serialized = source && source.serialize ? source.serialize() : null;
          const features = serialized && serialized.data && serialized.data.features ? serialized.data.features : [];
          const layer = sourceId === "plants" ? "pin-label" : "nearby-label";
          if (!map.getLayer(layer)) return;
          const rendered = {};
          map.queryRenderedFeatures({ layers: [layer] }).forEach(function (feature) {
            const id = feature.properties && feature.properties.id;
            if (id) rendered[id] = true;
          });
          const missed = {};
          Object.keys(rendered).forEach(function (id) { delete cullMiss[id]; });
          features.forEach(function (feature) {
            const props = feature.properties || {};
            const coords = feature.geometry && feature.geometry.coordinates;
            if (!props.id || props.hide || !coords || rendered[props.id]) return;
            const point = map.project(coords);
            if (point.x < 0 || point.y < 0 || point.x > size.width || point.y > size.height) return;
            const key = placeKey(props.anchor, props.maxWidth, props.radial);
            if (cullMiss[props.id] === key) note({ properties: props }, "unplaced");
            else missed[props.id] = key;
          });
          Object.keys(missed).forEach(function (id) { cullMiss[id] = missed[id]; });
        });
        return bad;
      }
      function commitLabels() {
        window.__farAnchorKey = "";
        window.__nearAnchorKey = "";
        aimNeighborLabels();
      }
      map.on("moveend", function () {
        aimSelectedLabel();
      });
      map.on("idle", function () {
        noteTileGapReady();
        aimSelectedLabel();
        if (selectedId) {
          neighborLabelsVisible(false);
          return;
        }
        const stamp = cameraStamp();
        if (stamp !== cullCamera) {
          cullCamera = stamp;
          cullReject = {};
          cullMiss = {};
          cullPass = 0;
          commitLabels();
          return;
        }
        const before = JSON.stringify(cullReject);
        scanBadLabels();
        const changed = JSON.stringify(cullReject) !== before;
        if (!changed) return;
        cullPass += 1;
        if (cullPass >= 24) {
          Object.keys(cullReject).forEach(function (id) { cullReject[id].__all = true; });
        }
        commitLabels();
      });
      map.on("load", function () {
        markLoaded("load");
        announce();
      });
      // A silent drop: the style arrived, the tiles never answer. Draw the pins
      // on the bare map and let the stall check below raise the banner (VC49-05).
      map.once("style.load", function () {
        styleParsed = true;
        setTimeout(function () {
          if (window.__mapLoadedPosted) return;
          markLoaded("style-ready tiles-pending");
          announce();
        }, ${STYLE_READY_GRACE_MS});
      });
      let tileStallSince = 0;
      setInterval(function () {
        if (!window.__mapLoadedPosted || tilesBroken || !map.areTilesLoaded) {
          tileStallSince = 0;
          return;
        }
        if (map.areTilesLoaded()) {
          tileStallSince = 0;
          return;
        }
        const now = Date.now();
        if (!tileStallSince) tileStallSince = now;
        if (now - tileStallSince < ${TILE_STALL_MS}) return;
        tileStallSince = 0;
        tileErrors += 1;
        tilesBroken = true;
        tileGapReason = "stalled";
        post({ type: "log", level: "warn", message: "tiles stalled" });
        post({ type: "tiles-incomplete", reason: "stalled" });
        retryTiles();
      }, 1000);
      // After a hang the held requests fail when the network comes back, and
      // MapLibre leaves those tiles errored. Ask again until they load (VC51-04).
      setInterval(function () {
        if (!tilesBroken || !window.__mapLoadedPosted) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        if (erroredTileCount() > 0 || lostTileJson().length > 0) retryTiles();
      }, ${TILE_ERROR_RETRY_MS});
      // A lost TileJSON doesn't always come with a tile error the banner logic saw:
      // keep asking for it while online, banner or not (VC54-05).
      setInterval(function () {
        if (!window.__mapLoadedPosted || tilesBroken) return;
        if (typeof navigator !== "undefined" && navigator.onLine === false) return;
        if (lostTileJson().length === 0) return;
        noteTileGap("tile json lost");
        reloadTileJson();
      }, ${TILE_ERROR_RETRY_MS});
      window.addEventListener("online", function () {
        if (tilesBroken || erroredTileCount() > 0 || lostTileJson().length > 0) retryTiles(tilesBroken);
      });
      setTimeout(function () {
        if (!map.loaded()) return;
        markLoaded("loaded-check");
        announce();
      }, 800);
      }
      function startMap(style, buffer) {
        try {
          boot(style, buffer);
        } catch (err) {
          fail(err && err.message ? err.message : err, true);
        }
      }
      if (window.ReactNativeWebView) {
        post({ type: "milestone", name: "boot-style-url" });
        if (!webglAvailable()) fail("webgl", true);
        else startMap(STYLE_URL, false);
      } else {
        fetch(STYLE_URL).then(function (res) {
          if (!res.ok) throw new Error("map style");
          return res.json();
        }).then(function (style) {
          try {
            if (style.layers) {
              style.layers.forEach(function (layer) {
                if (layer.filter) layer.filter = numericFilter(layer.filter);
              });
            }
          } catch (err) {
            report(err && err.message ? err.message : err);
            startMap(STYLE_URL, true);
            return;
          }
          startMap(style, true);
        }).catch(function (err) {
          report(err && err.message ? err.message : err);
          if (typeof navigator !== "undefined" && navigator.onLine === false) {
            fail("offline", true);
            return;
          }
          startMap(STYLE_URL, true);
        });
      }
    }
  </script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
}

/** Keep an inlined library from closing the surrounding style or script tag. */
function embedMapAsset(source: string, closingTag: string): string {
  return source.replace(new RegExp(`</${closingTag}`, "gi"), `<\\/${closingTag}`);
}
