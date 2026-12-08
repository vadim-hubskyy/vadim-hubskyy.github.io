(function () {
  "use strict";

  /* =====================================================================
   *  Допоміжне
   * ===================================================================== */
  const $ = (id) => document.getElementById(id);
  const mapEl = $("map");
  const panelEl = $("infoPanel");

  const ESC_MAP = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  const esc = (v) => String(v == null ? "" : v).replace(/[&<>"']/g, (c) => ESC_MAP[c]);
  const fmt = (n) => Number(n).toLocaleString("uk-UA");

  const store = {
    get(key, fallback) {
      try {
        const v = window.localStorage.getItem("atlas." + key);
        return v === null ? fallback : v;
      } catch (_) {
        return fallback;
      }
    },
    set(key, value) {
      try {
        window.localStorage.setItem("atlas." + key, String(value));
      } catch (_) {
        /* приватний режим / заборонене сховище — не критично */
      }
    }
  };

  function showFatal(msg) {
    const html = `<div class="error-box"><h3>Помилка запуску</h3><p>${esc(msg)}</p></div>`;
    (mapEl || document.body).innerHTML = html;
  }

  if (typeof L === "undefined") {
    showFatal("Не завантажилась бібліотека Leaflet. Перевірте з'єднання з інтернетом і оновіть сторінку.");
    return;
  }
  if (typeof MOUNTAINS_DATA === "undefined" || !MOUNTAINS_DATA || !Array.isArray(MOUNTAINS_DATA.features)) {
    showFatal("Не знайдено коректних даних у data/mountains.js.");
    return;
  }

  const debounce = (fn, ms) => {
    let t = null;
    return (...a) => {
      clearTimeout(t);
      t = setTimeout(() => fn(...a), ms);
    };
  };
  const shuffle = (arr) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  };

  const mq = (q) => (window.matchMedia ? window.matchMedia(q).matches : false);
  const COARSE = mq("(pointer: coarse)");
  const CAN_HOVER = mq("(hover: hover)") && !COARSE;
  const REDUCED = mq("(prefers-reduced-motion: reduce)");

  /* =====================================================================
   *  Константи
   * ===================================================================== */
  const UKRAINE_BOUNDS = L.latLngBounds([44.2, 22.0], [52.5, 40.4]);
  const WORLD_VIEW = { center: [25, 10], zoom: 2 };

  const HEIGHT_CLASSES = [
    { max: 1000, color: "#c9a274", label: "до 1000 м" },
    { max: 2000, color: "#a46b3e", label: "1000–2000 м" },
    { max: 3000, color: "#7c4722", label: "2000–3000 м" },
    { max: 5000, color: "#562c12", label: "3000–5000 м" },
    { max: Infinity, color: "#331707", label: "5000+ м" }
  ];
  const heightColor = (h) => {
    const v = typeof h === "number" ? h : 0;
    return (HEIGHT_CLASSES.find((c) => v < c.max) || HEIGHT_CLASSES[HEIGHT_CLASSES.length - 1]).color;
  };

  const PLAIN_PALETTE = {
    lowland: { stroke: "#15803d", fill: "#4ade80" },
    upland: { stroke: "#b45309", fill: "#facc15" }
  };
  const RANGE_COLOR = "#b4381c";
  const TRAINER_DOT = "#3d5a80";
  const MARK_COLORS = { correct: "#16a34a", wrong: "#dc2626", reveal: "#f59e0b", target: "#f59e0b" };

  const TYPE_LABEL = { peak: "Вершина", range: "Гірська система", lowland: "Низовина", upland: "Височина / плоскогір'я" };
  const GROUP_TITLE = { peak: "Вершини", range: "Гірські системи та хребти", plain: "Рівнини" };

  // [назва, широта, довгота, мінімальний зум]
  const COUNTRIES = [
    ["Україна", 49.0, 31.5, 4], ["Польща", 52.0, 19.4, 4], ["Словаччина", 48.7, 19.7, 5], ["Румунія", 45.9, 25.0, 4],
    ["Угорщина", 47.1, 19.5, 5], ["Молдова", 47.2, 28.5, 6], ["Білорусь", 53.7, 27.9, 4], ["Росія", 60.0, 80.0, 2],
    ["Туреччина", 39.0, 35.2, 4], ["Грузія", 42.2, 43.5, 5], ["Вірменія", 40.2, 44.9, 6], ["Азербайджан", 40.4, 47.7, 5],
    ["Іран", 32.4, 53.7, 3], ["Ірак", 33.0, 43.7, 4], ["Саудівська Аравія", 24.0, 45.0, 3], ["Казахстан", 48.0, 67.0, 3],
    ["Узбекистан", 41.4, 64.5, 4], ["Туркменістан", 39.0, 59.5, 4], ["Киргизстан", 41.2, 74.7, 5], ["Таджикистан", 38.8, 71.0, 5],
    ["Афганістан", 33.9, 67.7, 4], ["Пакистан", 30.0, 69.5, 4], ["Індія", 22.0, 79.0, 3], ["Непал", 28.3, 84.0, 5],
    ["Бутан", 27.4, 90.4, 6], ["Бангладеш", 23.8, 90.3, 5], ["М'янма", 21.0, 96.0, 4], ["Китай", 35.0, 103.0, 3],
    ["Монголія", 46.8, 103.0, 4], ["Японія", 36.5, 138.5, 4], ["Південна Корея", 36.5, 128.0, 5], ["Індонезія", -2.0, 115.0, 3],
    ["Папуа Нова Гвінея", -6.3, 144.0, 4], ["Австралія", -25.0, 134.0, 3], ["Нова Зеландія", -41.5, 172.5, 4],
    ["Франція", 46.6, 2.4, 4], ["Іспанія", 40.2, -3.7, 4], ["Португалія", 39.6, -8.0, 5], ["Італія", 42.8, 12.6, 4],
    ["Швейцарія", 46.8, 8.2, 6], ["Австрія", 47.5, 14.5, 5], ["Німеччина", 51.1, 10.4, 4], ["Чехія", 49.8, 15.5, 5],
    ["Словенія", 46.1, 14.8, 7], ["Хорватія", 45.2, 15.5, 6], ["Сербія", 44.0, 21.0, 6], ["Болгарія", 42.7, 25.2, 5],
    ["Греція", 39.0, 22.0, 5], ["Велика Британія", 54.0, -2.5, 4], ["Ірландія", 53.3, -8.0, 5], ["Норвегія", 61.0, 9.0, 4],
    ["Швеція", 62.0, 15.0, 4], ["Фінляндія", 64.0, 26.0, 4], ["Ісландія", 64.9, -18.5, 4],
    ["Марокко", 31.8, -6.5, 4], ["Алжир", 28.0, 2.6, 3], ["Туніс", 34.0, 9.5, 5], ["Лівія", 27.0, 17.0, 3], ["Єгипет", 26.5, 29.8, 3],
    ["Ефіопія", 8.9, 39.6, 4], ["Кенія", 0.5, 37.9, 4], ["Танзанія", -6.3, 34.8, 4], ["Уганда", 1.4, 32.3, 5],
    ["ДР Конго", -2.9, 23.6, 3], ["Ангола", -12.3, 17.5, 4], ["Намібія", -22.0, 17.0, 4], ["ПАР", -29.0, 24.5, 4],
    ["Лесото", -29.6, 28.2, 7], ["Нігерія", 9.6, 8.1, 4], ["Малі", 17.5, -3.5, 4], ["Чад", 15.4, 18.7, 4], ["Судан", 15.5, 30.0, 4],
    ["Мозамбік", -17.3, 35.0, 4], ["Мадагаскар", -19.4, 46.7, 4],
    ["Канада", 58.0, -106.0, 2], ["США", 39.5, -98.5, 3], ["Мексика", 23.5, -102.0, 3], ["Колумбія", 4.2, -73.0, 4],
    ["Венесуела", 7.2, -66.0, 4], ["Еквадор", -1.4, -78.4, 6], ["Перу", -9.4, -75.0, 4], ["Болівія", -16.7, -64.7, 4],
    ["Бразилія", -10.0, -52.0, 3], ["Парагвай", -23.3, -58.4, 5], ["Чилі", -35.0, -71.4, 4], ["Аргентина", -35.0, -65.0, 3],
    ["Уругвай", -32.8, -56.0, 6], ["Антарктида", -80.0, 20.0, 2]
  ];

  const WIKI_HOST = "https://uk.wikipedia.org/";
  const WIKI_IMG_HOST = "https://upload.wikimedia.org/";

  /* =====================================================================
   *  Модель даних
   * ===================================================================== */
  const stripPrefix = (s) => String(s).replace(/^(г\.|влк\.|пік)\s+/i, "");
  const ellipsis = (s, n) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

  function pathLength(path) {
    let len = 0;
    for (let i = 1; i < path.length; i++) len += Math.hypot(path[i].lat - path[i - 1].lat, path[i].lng - path[i - 1].lng);
    return len;
  }
  function midpointAlong(path) {
    const half = pathLength(path) / 2;
    let acc = 0;
    for (let i = 1; i < path.length; i++) {
      const seg = Math.hypot(path[i].lat - path[i - 1].lat, path[i].lng - path[i - 1].lng);
      if (acc + seg >= half && seg > 0) {
        const t = (half - acc) / seg;
        return L.latLng(
          path[i - 1].lat + (path[i].lat - path[i - 1].lat) * t,
          path[i - 1].lng + (path[i].lng - path[i - 1].lng) * t
        );
      }
      acc += seg;
    }
    return path[Math.floor(path.length / 2)];
  }
  function ringContains(ring, lat, lng) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const yi = ring[i][0], xi = ring[i][1], yj = ring[j][0], xj = ring[j][1];
      if (yi > lat !== yj > lat && lng < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  function ringCentroid(ring) {
    let a = 0, cx = 0, cy = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const f = ring[j][1] * ring[i][0] - ring[i][1] * ring[j][0];
      a += f;
      cx += (ring[j][1] + ring[i][1]) * f;
      cy += (ring[j][0] + ring[i][0]) * f;
    }
    if (!a) return null;
    return L.latLng(cy / (3 * a), cx / (3 * a));
  }

  function makeEntry(f) {
    const p = f.properties, g = f.geometry;
    const kind = g.type === "Point" ? "point" : g.type === "LineString" ? "line" : "poly";
    const e = {
      id: p.id || p.name,
      f, p, kind,
      group: p.category === "peak" ? "peak" : p.category === "range" ? "range" : "plain",
      num: 0,
      layers: {}
    };
    if (kind === "point") {
      e.latlng = L.latLng(g.coordinates[1], g.coordinates[0]);
      e.bounds = L.latLngBounds([e.latlng, e.latlng]);
    } else if (kind === "line") {
      e.path = g.coordinates.map((c) => L.latLng(c[1], c[0]));
      e.bounds = L.latLngBounds(e.path);
      e.latlng = midpointAlong(e.path);
      e.len = pathLength(e.path);
    } else {
      e.ring = g.coordinates[0].map((c) => [c[1], c[0]]);
      e.path = e.ring.map((c) => L.latLng(c[0], c[1]));
      e.bounds = L.latLngBounds(e.path);
      const sw = e.bounds.getSouthWest(), ne = e.bounds.getNorthEast();
      e.area = (ne.lat - sw.lat) * (ne.lng - sw.lng);
      const c = ringCentroid(e.ring);
      e.latlng = c && ringContains(e.ring, c.lat, c.lng) ? c : e.bounds.getCenter();
    }
    e.priority =
      e.group === "range" ? 1e6 + (p.heightM || 0)
      : e.group === "plain" ? 5e5 + (e.area || 0) * 10
      : (p.heightM || 0) + (p.isUkraine ? 2500 : 0);
    return e;
  }

  const ENTRIES = MOUNTAINS_DATA.features.map(makeEntry);
  const BY_ID = new Map(ENTRIES.map((e) => [e.id, e]));

  /* =====================================================================
   *  Карта
   * ===================================================================== */
  const map = L.map("map", {
    center: [48.4, 24.5],
    zoom: 6,
    minZoom: 2,
    maxZoom: 13,
    worldCopyJump: true,
    zoomSnap: 0.5,
    zoomDelta: 0.5,
    wheelPxPerZoomLevel: 90
  });

  function makePane(name, z) {
    const pane = map.createPane(name);
    pane.style.zIndex = String(z);
    pane.style.pointerEvents = "none";
  }
  makePane("polys", 410);
  makePane("countryLbl", 415);
  makePane("lines", 420);
  makePane("halo", 425);
  makePane("dots", 430);
  makePane("labelPane", 640);

  L.control.scale({ imperial: false, position: "bottomleft" }).addTo(map);

  const BASEMAPS = {
    physical: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Physical_Map/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles © Esri", maxNativeZoom: 8, maxZoom: 13 }
    ),
    relief: L.tileLayer(
      "https://server.arcgisonline.com/ArcGIS/rest/services/World_Shaded_Relief/MapServer/tile/{z}/{y}/{x}",
      { attribution: "Tiles © Esri", maxNativeZoom: 13, maxZoom: 13 }
    )
  };
  let activeBase = null;
  let tileErrors = 0;
  let tileErrorTimer = null;
  let toastTimer = null;

  function toast(msg, ms = 6000) {
    const el = $("toast");
    if (!el) return;
    el.textContent = msg;
    el.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { el.hidden = true; }, ms);
  }

  Object.values(BASEMAPS).forEach((layer) => {
    layer.on("tileerror", () => {
      tileErrors += 1;
      if (tileErrors === 8) {
        toast("Підкладка карти не завантажується. Перевірте інтернет або оберіть «Без підкладки».");
      }
      clearTimeout(tileErrorTimer);
      tileErrorTimer = setTimeout(() => { tileErrors = 0; }, 10000);
    });
  });

  function setBasemap(key) {
    if (activeBase) {
      map.removeLayer(activeBase);
      activeBase = null;
    }
    tileErrors = 0;
    if (BASEMAPS[key]) activeBase = BASEMAPS[key].addTo(map);
    mapEl.style.background = key === "none" ? "#eef2f5" : "";
  }

  const overlayGroup = L.layerGroup().addTo(map);
  const labelGroup = L.layerGroup().addTo(map);

  /* =====================================================================
   *  Стан
   * ===================================================================== */
  const el = {
    region: $("regionFilter"), type: $("typeFilter"), basemap: $("basemapSelect"),
    labelMode: $("labelModeSelect"), countries: $("countriesToggle"), session: $("sessionLengthSelect"),
    guideBtn: $("modeGuideBtn"), trainerBtn: $("modeTrainerBtn"),
    labelField: $("labelModeField"), sessionField: $("sessionField"), legend: $("legend")
  };

  let mode = "guide";
  let filtered = [];
  let hover = null;
  let selected = null;
  let listQuery = "";
  const marks = new Map(); // id -> correct | wrong | reveal | target

  /* =====================================================================
   *  Малювання об'єктів
   * ===================================================================== */
  const dotRadius = () => Math.max(4, Math.min(8, 3 + map.getZoom() * 0.55)) * (COARSE ? 1.2 : 1);

  function stateOf(e) {
    return marks.get(e.id) || (e === selected ? "selected" : e === hover ? "hover" : "idle");
  }

  function buildLayers(e) {
    if (e.kind === "point") {
      e.layers.halo = L.circleMarker(e.latlng, { pane: "halo", interactive: false, radius: 14, stroke: false, fillOpacity: 0 });
      e.layers.dot = L.circleMarker(e.latlng, { pane: "dots", interactive: false, radius: 5 });
    } else if (e.kind === "line") {
      const opt = { pane: "lines", interactive: false, lineCap: "round", lineJoin: "round" };
      e.layers.casing = L.polyline(e.path, opt);
      e.layers.main = L.polyline(e.path, opt);
    } else {
      e.layers.poly = L.polygon(e.path, { pane: "polys", interactive: false });
    }
    Object.values(e.layers).forEach((l) => l.addTo(overlayGroup));
    applyStyle(e);
  }

  function applyStyle(e) {
    const st = stateOf(e);
    const mark = MARK_COLORS[st];
    const p = e.p;

    if (e.kind === "point") {
      const r = dotRadius();
      let fill = mode === "trainer" ? TRAINER_DOT : heightColor(p.heightM);
      let rad = r, stroke = "#ffffff", weight = 2, halo = 0;
      if (st === "hover") { rad = r + 2.5; stroke = "#231b15"; }
      if (st === "selected") { rad = r + 4; stroke = "#231b15"; weight = 3; halo = 0.3; }
      if (mark) { fill = mark; rad = r + 4; stroke = "#231b15"; weight = 2.5; halo = 0.38; }
      e.layers.dot.setStyle({ radius: rad, fillColor: fill, color: stroke, weight, opacity: 1, fillOpacity: 0.96 });
      e.layers.halo.setStyle({ radius: rad + 11, fillColor: fill, fillOpacity: halo });
      if (st !== "idle") e.layers.dot.bringToFront();
    } else if (e.kind === "line") {
      const w = COARSE ? 4.5 : 3.5;
      let color = RANGE_COLOR, weight = w, casingColor = "#ffffff", casingW = w + 3, casingOp = 0.6;
      if (st === "hover") { color = "#7c2d12"; weight = w + 2; casingW = w + 5; }
      if (st === "selected") { color = "#3f1307"; weight = w + 3; casingColor = "#fbbf24"; casingW = w + 8; casingOp = 0.9; }
      if (mark) { color = mark; weight = w + 3; casingW = w + 6; casingOp = 0.85; }
      e.layers.casing.setStyle({ color: casingColor, weight: casingW, opacity: casingOp });
      e.layers.main.setStyle({ color, weight, opacity: 0.95 });
      if (st !== "idle") { e.layers.casing.bringToFront(); e.layers.main.bringToFront(); }
    } else {
      const pal = PLAIN_PALETTE[p.category] || PLAIN_PALETTE.upland;
      let s = { color: pal.stroke, weight: 1.8, opacity: 0.85, fillColor: pal.fill, fillOpacity: 0.28 };
      if (st === "hover") s = { color: pal.stroke, weight: 2.8, opacity: 1, fillColor: pal.fill, fillOpacity: 0.45 };
      if (st === "selected") s = { color: "#231b15", weight: 3, opacity: 1, fillColor: pal.fill, fillOpacity: 0.5 };
      if (mark) s = { color: mark, weight: 3.5, opacity: 1, fillColor: mark, fillOpacity: 0.42 };
      e.layers.poly.setStyle(s);
    }
  }

  const restyleAll = () => filtered.forEach(applyStyle);

  function setMark(e, value) {
    if (value) marks.set(e.id, value); else marks.delete(e.id);
    applyStyle(e);
  }
  function clearMarks() {
    const ids = [...marks.keys()];
    marks.clear();
    ids.forEach((id) => { const e = BY_ID.get(id); if (e && e.layers && (e.layers.dot || e.layers.main || e.layers.poly)) applyStyle(e); });
  }

  /* =====================================================================
   *  Підписи без накладань
   * ===================================================================== */
  const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  const LBL = {
    peak: { font: `600 12px ${FONT}`, padX: 10, h: 20 },
    range: { font: `700 11px ${FONT}`, padX: 10, h: 20, upper: true, spacing: 0.4 },
    plain: { font: `italic 600 12px ${FONT}`, padX: 10, h: 20 },
    country: { font: `600 11px ${FONT}`, padX: 2, h: 14, upper: true, spacing: 1 },
    num: { font: `700 11px ${FONT}`, padX: 14, h: 20 }
  };
  const measureCtx = document.createElement("canvas").getContext("2d");
  function labelSize(text, spec) {
    measureCtx.font = spec.font;
    const t = spec.upper ? text.toUpperCase() : text;
    const w = measureCtx.measureText(t).width + (spec.spacing || 0) * t.length + spec.padX;
    return { w: Math.ceil(w), h: spec.h };
  }
  const overlaps = (a, b) => a.x < b.x + b.w + 2 && a.x + a.w + 2 > b.x && a.y < b.y + b.h + 1 && a.y + a.h + 1 > b.y;

  function labelText(e, numbers) {
    if (numbers) return String(e.num);
    if (e.group === "peak") return `${stripPrefix(e.p.name)} · ${e.p.heightM}`;
    return ellipsis(e.p.name, 30);
  }

  function refreshLabels() {
    labelGroup.clearLayers();
    const size = map.getSize();
    const placed = [];
    const rr = dotRadius();
    const inView = (r) => r.x >= 2 && r.y >= 2 && r.x + r.w <= size.x - 2 && r.y + r.h <= size.y - 2;

    // точки-маркери займають місце, щоб підписи не накривали сусідні вершини
    const dotPts = new Map();
    filtered.forEach((e) => {
      if (e.kind !== "point") return;
      const pt = map.latLngToContainerPoint(e.latlng);
      dotPts.set(e.id, pt);
      placed.push({ x: pt.x - rr - 2, y: pt.y - rr - 2, w: rr * 2 + 4, h: rr * 2 + 4 });
    });

    const addLabel = (latlng, rect, anchorPt, text, cls) => {
      const icon = L.divIcon({
        className: "map-label-wrap",
        html: `<span class="map-label ${cls}">${esc(text)}</span>`,
        iconSize: [rect.w, rect.h],
        iconAnchor: [anchorPt.x - rect.x, anchorPt.y - rect.y]
      });
      L.marker(latlng, { icon, interactive: false, keyboard: false, pane: "labelPane" }).addTo(labelGroup);
      placed.push(rect);
    };

    const showObjects = mode === "guide" && el.labelMode.value !== "off";
    if (showObjects) {
      const numbers = el.labelMode.value === "numbers";
      const order = filtered.slice().sort((a, b) => b.priority - a.priority);
      order.forEach((e) => {
        const text = labelText(e, numbers);
        const spec = numbers ? LBL.num : LBL[e.group];
        const { w, h } = labelSize(text, spec);
        const pt = dotPts.get(e.id) || map.latLngToContainerPoint(e.latlng);
        const cands = e.kind === "point"
          ? [
              { x: pt.x + rr + 4, y: pt.y - h / 2 },
              { x: pt.x - rr - 4 - w, y: pt.y - h / 2 },
              { x: pt.x - w / 2, y: pt.y - rr - 4 - h },
              { x: pt.x - w / 2, y: pt.y + rr + 4 }
            ]
          : [{ x: pt.x - w / 2, y: pt.y - h / 2 }];
        for (const c of cands) {
          const rect = { x: c.x, y: c.y, w, h };
          if (!inView(rect) || placed.some((o) => overlaps(rect, o))) continue;
          const cls = (numbers ? "num " : "") + e.group + (e === selected ? " sel" : "");
          addLabel(e.latlng, rect, pt, text, cls);
          break;
        }
      });
    }

    if (el.countries.checked) {
      const z = map.getZoom();
      COUNTRIES.forEach(([name, lat, lng, minZoom]) => {
        if (z < minZoom) return;
        const ll = L.latLng(lat, lng);
        const pt = map.latLngToContainerPoint(ll);
        const { w, h } = labelSize(name, LBL.country);
        const rect = { x: pt.x - w / 2, y: pt.y - h / 2, w, h };
        if (!inView(rect) || placed.some((o) => overlaps(rect, o))) return;
        addLabel(ll, rect, pt, name, "country");
      });
    }
  }
  const refreshLabelsSoon = debounce(refreshLabels, 60);

  /* =====================================================================
   *  Пошук об'єкта під курсором / пальцем
   * ===================================================================== */
  function distToSegment(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const l2 = dx * dx + dy * dy;
    let t = l2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2 : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }

  function hitTest(cp, ll) {
    const tolPoint = COARSE ? 24 : 15;
    const tolLine = COARSE ? 20 : 11;

    // 1) точки: найближча в межах допуску
    let best = null, bestD = Infinity;
    for (const e of filtered) {
      if (e.kind !== "point") continue;
      const d = cp.distanceTo(map.latLngToContainerPoint(e.latlng));
      if (d <= tolPoint && d < bestD) { best = e; bestD = d; }
    }
    if (best) return best;

    // 2) лінії: найближча; при майже рівній відстані — коротша (конкретніша)
    bestD = Infinity;
    for (const e of filtered) {
      if (e.kind !== "line") continue;
      let d = Infinity;
      let prev = map.latLngToContainerPoint(e.path[0]);
      for (let i = 1; i < e.path.length; i++) {
        const cur = map.latLngToContainerPoint(e.path[i]);
        d = Math.min(d, distToSegment(cp, prev, cur));
        prev = cur;
      }
      if (d > tolLine) continue;
      if (!best || d < bestD - 4 || (Math.abs(d - bestD) <= 4 && e.len < best.len)) { best = e; bestD = d; }
    }
    if (best) return best;

    // 3) площі: найменша з тих, що містять точку
    for (const e of filtered) {
      if (e.kind !== "poly" || !e.bounds.contains(ll)) continue;
      if (ringContains(e.ring, ll.lat, ll.lng) && (!best || e.area < best.area)) best = e;
    }
    return best;
  }

  /* ---- підказка біля курсора ---- */
  const tipEl = document.createElement("div");
  tipEl.className = "hover-tip";
  tipEl.hidden = true;
  mapEl.appendChild(tipEl);

  function showTip(e, cp) {
    if (mode !== "guide" || !e) { tipEl.hidden = true; return; }
    const extra = e.group === "peak" ? `${fmt(e.p.heightM)} м` : e.p.categoryLabel;
    tipEl.innerHTML = `<strong>${esc(e.p.name)}</strong><small>${esc(e.p.countryLabel)} · ${esc(extra)}</small>`;
    tipEl.hidden = false;
    const size = map.getSize();
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight;
    let x = cp.x + 14, y = cp.y + 14;
    if (x + w > size.x - 4) x = cp.x - w - 12;
    if (y + h > size.y - 4) y = cp.y - h - 12;
    tipEl.style.left = Math.max(4, x) + "px";
    tipEl.style.top = Math.max(4, y) + "px";
  }

  function setHover(e) {
    if (hover === e) return;
    const old = hover;
    hover = e;
    if (old) applyStyle(old);
    if (e) applyStyle(e);
    mapEl.classList.toggle("hot", !!e);
  }

  if (CAN_HOVER) {
    let raf = 0, lastEv = null;
    map.on("mousemove", (ev) => {
      lastEv = ev;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (!lastEv) return;
        const e = hitTest(lastEv.containerPoint, lastEv.latlng);
        setHover(e);
        showTip(e, lastEv.containerPoint);
      });
    });
    map.on("mouseout", () => { lastEv = null; setHover(null); tipEl.hidden = true; });
    map.on("movestart", () => { tipEl.hidden = true; });
  }

  map.on("click", (ev) => {
    const e = hitTest(ev.containerPoint, ev.latlng);
    if (mode === "guide") {
      if (e) selectEntry(e, { fromMap: true });
      else if (selected) clearSelection();
    } else if (e) {
      onTrainerMapPick(e);
    }
  });

  /* =====================================================================
   *  Навігація по карті
   * ===================================================================== */
  const moveOpts = () => ({ animate: !REDUCED, duration: 0.7 });

  function focusEntry(e, force) {
    const z = map.getZoom();
    if (e.kind === "point") {
      const target = e.p.isUkraine ? 10 : 7;
      if (force || z < target - 1) {
        if (REDUCED) map.setView(e.latlng, Math.max(z, target), { animate: false });
        else map.flyTo(e.latlng, Math.max(z, target), moveOpts());
      } else if (!map.getBounds().pad(-0.15).contains(e.latlng)) {
        map.panTo(e.latlng, moveOpts());
      }
      return;
    }
    if (!force && map.getBounds().contains(e.bounds) && z >= 4) return;
    const maxZ = e.kind === "poly" ? 8 : e.p.isUkraine ? 9 : 7;
    const b = e.bounds.pad(0.15);
    if (REDUCED) map.fitBounds(b, { maxZoom: maxZ, animate: false });
    else map.flyToBounds(b, { maxZoom: maxZ, duration: 0.7 });
  }

  function fitToFiltered() {
    const region = el.region.value;
    if (region === "world") { map.setView(WORLD_VIEW.center, WORLD_VIEW.zoom, { animate: false }); return; }
    if (region === "ukraine") { map.fitBounds(UKRAINE_BOUNDS, { padding: [10, 10], maxZoom: 8, animate: false }); return; }
    if (!filtered.length) return;
    const b = L.latLngBounds([]);
    filtered.forEach((e) => b.extend(e.bounds));
    if (b.isValid()) map.fitBounds(b, { padding: [30, 30], maxZoom: region === "antarctica" ? 3 : 6, animate: false });
  }

  /* =====================================================================
   *  Фільтри
   * ===================================================================== */
  function matchesRegion(e, region) {
    if (region === "world") return true;
    if (region === "ukraine") return !!e.p.isUkraine;
    return e.p.region === region;
  }
  function matchesType(e, type) {
    if (type === "all") return true;
    if (type === "plains") return e.group === "plain";
    return e.group === type;
  }
  const GROUP_ORDER = { peak: 0, range: 1, plain: 2 };

  function computeFiltered() {
    const region = el.region.value, type = el.type.value;
    const list = ENTRIES.filter((e) => matchesRegion(e, region) && matchesType(e, type));
    list.sort((a, b) => {
      if (a.group !== b.group) return GROUP_ORDER[a.group] - GROUP_ORDER[b.group];
      if (a.group === "plain") return a.p.name.localeCompare(b.p.name, "uk");
      return b.p.heightM - a.p.heightM || a.p.name.localeCompare(b.p.name, "uk");
    });
    list.forEach((e, i) => { e.num = i + 1; });
    return list;
  }

  function applyFilters(fit) {
    overlayGroup.clearLayers();
    ENTRIES.forEach((e) => { e.layers = {}; });
    hover = null;
    mapEl.classList.remove("hot");
    tipEl.hidden = true;
    filtered = computeFiltered();
    if (selected && !filtered.includes(selected)) selected = null;
    filtered.forEach(buildLayers);
    if (fit) fitToFiltered();
    refreshLabels();
    renderLegend();
    if (mode === "guide") renderGuideShell();
  }

  /* =====================================================================
   *  Легенда
   * ===================================================================== */
  function renderLegend() {
    if (mode !== "guide") { el.legend.hidden = true; return; }
    el.legend.hidden = false;
    const dots = HEIGHT_CLASSES.map(
      (c) => `<span class="lg-item"><span class="lg-dot" style="background:${c.color}"></span>${esc(c.label)}</span>`
    ).join("");
    el.legend.innerHTML = `
      <span class="legend-group"><span class="legend-title">Вершини:</span>${dots}</span>
      <span class="legend-group"><span class="lg-item"><span class="lg-line"></span>Хребти</span>
        <span class="lg-item"><span class="lg-box" style="border-color:#15803d;background:#4ade8055"></span>Низовини</span>
        <span class="lg-item"><span class="lg-box" style="border-color:#b45309;background:#facc1566"></span>Височини</span></span>`;
  }

  /* =====================================================================
   *  Режим «Довідник»
   * ===================================================================== */
  function clearSelection() {
    const old = selected;
    selected = null;
    if (old && old.layers && Object.keys(old.layers).length) applyStyle(old);
    renderCard();
    markListSelection();
    refreshLabels();
  }

  function selectEntry(e, opts) {
    const old = selected;
    selected = e;
    if (old && old !== e && Object.keys(old.layers).length) applyStyle(old);
    applyStyle(e);
    focusEntry(e, !(opts && opts.fromMap));
    renderCard();
    markListSelection();
    refreshLabels();
    panelEl.scrollTo ? panelEl.scrollTo({ top: 0, behavior: REDUCED ? "auto" : "smooth" }) : (panelEl.scrollTop = 0);
  }

  function renderGuideShell() {
    panelEl.innerHTML = `
      <input id="listSearch" class="search-input" type="search" autocomplete="off"
             placeholder="Пошук за назвою, країною чи системою…" aria-label="Пошук об'єкта" value="${esc(listQuery)}" />
      <div id="cardBox"></div>
      <section aria-label="Список об'єктів">
        <div class="list-head"><h3>Об'єкти у вибірці</h3><span class="list-count" id="listCount"></span></div>
        <div id="objList" class="item-list"></div>
      </section>`;
    $("listSearch").addEventListener("input", (ev) => { listQuery = ev.target.value; renderList(); });
    $("objList").addEventListener("click", (ev) => {
      const btn = ev.target.closest(".item-btn");
      if (!btn) return;
      const e = BY_ID.get(btn.dataset.id);
      if (e) selectEntry(e, { fromMap: false });
    });
    renderCard();
    renderList();
  }

  function entryHeightLabel(e) {
    const p = e.p;
    const note = p.heightNote ? ` (${esc(p.heightNote)})` : "";
    if (e.group === "peak") return `${fmt(p.heightM)} м`;
    if (e.group === "range") return `найвища точка ≈ ${fmt(p.heightM)} м${note}`;
    return `типова висота ≈ ${fmt(p.heightM)} м`;
  }

  function renderList() {
    const box = $("objList");
    if (!box) return;
    const q = listQuery.trim().toLowerCase();
    const items = q
      ? filtered.filter((e) => `${e.p.name} ${e.p.countryLabel} ${e.p.system}`.toLowerCase().includes(q))
      : filtered;
    $("listCount").textContent = q ? `${items.length} з ${filtered.length}` : String(filtered.length);
    if (!items.length) {
      box.innerHTML = `<div class="empty-list">Нічого не знайдено. Змініть запит або фільтри.</div>`;
      return;
    }
    let html = "", lastGroup = "";
    items.forEach((e) => {
      if (e.group !== lastGroup) {
        html += `<div class="group-title">${esc(GROUP_TITLE[e.group])}</div>`;
        lastGroup = e.group;
      }
      const color = e.group === "peak" ? heightColor(e.p.heightM) : e.group === "range" ? "#9a2f12" : "#166534";
      const sub = e.group === "peak" ? `${e.p.countryLabel} · ${fmt(e.p.heightM)} м` : `${e.p.countryLabel}`;
      html += `<button type="button" class="item-btn" data-id="${esc(e.id)}" aria-current="${e === selected}">
        <span class="item-num" style="--c:${color}">${e.num}</span>
        <span class="item-main"><strong>${esc(e.p.name)}</strong><small>${esc(sub)}</small></span>
      </button>`;
    });
    box.innerHTML = html;
  }

  function markListSelection() {
    const box = $("objList");
    if (!box) return;
    box.querySelectorAll(".item-btn").forEach((b) => {
      const on = !!selected && b.dataset.id === selected.id;
      b.setAttribute("aria-current", String(on));
      if (on && b.scrollIntoView) b.scrollIntoView({ block: "nearest" });
    });
  }

  function nearbyOf(e, n) {
    const a = e.latlng;
    return filtered
      .filter((o) => o !== e)
      .map((o) => ({ o, d: Math.hypot((o.latlng.lat - a.lat), (o.latlng.lng - a.lng) * Math.cos((a.lat * Math.PI) / 180)) }))
      .sort((x, y) => x.d - y.d)
      .slice(0, n)
      .map((x) => x.o);
  }

  function renderCard() {
    const box = $("cardBox");
    if (!box) return;
    if (!selected) {
      box.innerHTML = `<p class="hint">Натисніть на вершину, хребет чи рівнину на карті або виберіть об'єкт у списку нижче — тут з'явиться картка.${
        CAN_HOVER ? " Наведіть курсор — побачите назву одразу." : ""
      }</p>`;
      return;
    }
    const e = selected, p = e.p;
    const typeCls = e.group === "peak" ? "type-peak" : e.group === "range" ? "type-range" : "type-plain";
    const swatch = e.group === "peak"
      ? `<span class="height-swatch" style="background:${heightColor(p.heightM)}"></span>` : "";
    const near = nearbyOf(e, 4);

    box.innerHTML = `
      <article class="card">
        <div class="badge-row">
          <span class="badge ${typeCls}">${esc(TYPE_LABEL[p.category] || p.categoryLabel)}</span>
          <span class="badge">№ ${e.num}</span>
          <span class="badge">${esc(p.regionLabel)}</span>
        </div>
        <h2>${esc(p.name)}</h2>
        <figure class="wiki" id="wikiBox"><div class="wiki-loading">Завантаження фото з Вікіпедії…</div></figure>
        <dl class="facts">
          <dt>Країни</dt><dd>${esc(p.countryLabel)}</dd>
          <dt>Висота</dt><dd>${swatch}${entryHeightLabel(e)}</dd>
          <dt>Система</dt><dd>${esc(p.system)}</dd>
        </dl>
        <div class="description-box">${esc(p.description)}</div>
        ${near.length ? `<div><h3>Поруч</h3><div class="chips">${near
          .map((o) => `<button type="button" class="chip-btn" data-id="${esc(o.id)}">${esc(stripPrefix(o.p.name))}</button>`)
          .join("")}</div></div>` : ""}
        <button type="button" class="link-btn" id="clearSelBtn">Зняти виділення (Esc)</button>
      </article>`;

    box.querySelectorAll(".chip-btn").forEach((b) =>
      b.addEventListener("click", () => { const t = BY_ID.get(b.dataset.id); if (t) selectEntry(t, { fromMap: false }); })
    );
    $("clearSelBtn").addEventListener("click", clearSelection);
    loadWiki(e);
  }

  /* ---- Вікіпедія ---- */
  const wikiCache = new Map();
  async function fetchWiki(title) {
    if (wikiCache.has(title)) return wikiCache.get(title);
    let result = null;
    const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = setTimeout(() => ctrl && ctrl.abort(), 6000);
    try {
      const url = WIKI_HOST + "api/rest_v1/page/summary/" + encodeURIComponent(title.replace(/ /g, "_"));
      const res = await fetch(url, { signal: ctrl ? ctrl.signal : undefined, headers: { Accept: "application/json" } });
      if (res.ok) {
        const d = await res.json();
        const img = (d.thumbnail && d.thumbnail.source) || (d.originalimage && d.originalimage.source) || null;
        const page = d.content_urls && d.content_urls.desktop && d.content_urls.desktop.page;
        if (d.type === "standard") {
          result = {
            img: img && img.startsWith(WIKI_IMG_HOST) ? img : null,
            page: page && page.startsWith(WIKI_HOST) ? page : null
          };
        }
      }
    } catch (_) {
      result = null;
    } finally {
      clearTimeout(timer);
    }
    wikiCache.set(title, result);
    return result;
  }

  async function loadWiki(e) {
    const data = await fetchWiki(e.p.wikiTitle || stripPrefix(e.p.name));
    const box = $("wikiBox");
    if (!box || selected !== e) return;
    if (!data || !data.img) { box.hidden = true; return; }
    box.innerHTML = "";
    const img = document.createElement("img");
    img.alt = e.p.name;
    img.loading = "lazy";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => { box.hidden = true; });
    img.src = data.img;
    const cap = document.createElement("figcaption");
    cap.textContent = "Фото: Вікіпедія";
    if (data.page) {
      const a = document.createElement("a");
      a.href = data.page;
      a.target = "_blank";
      a.rel = "noopener noreferrer";
      a.textContent = "Читати статтю";
      cap.append(" · ", a);
    }
    box.append(img, cap);
  }

  /* =====================================================================
   *  Режим «Тренажер»
   * ===================================================================== */
  const T = {
    kind: store.get("tkind", "find") === "country" ? "country" : "find",
    deck: [], idx: 0, target: null,
    attempts: 0, firstWrong: null, solved: false,
    score: 0, done: 0, total: 10, finished: false,
    first: 0, second: 0, missed: 0,
    mistakes: [], feedback: null, practice: false,
    options: [], disabled: new Set(), newRecord: false
  };

  const hasProgress = () => mode === "trainer" && !T.finished && T.done > 0;
  function confirmAbort() {
    return !hasProgress() || window.confirm("Поточний раунд ще не завершено. Продовжити й скинути прогрес?");
  }

  const mkMistake = (e, reason) => ({
    id: e.id, name: e.p.name, countryLabel: e.p.countryLabel, system: e.p.system, heightM: e.p.heightM, reason
  });

  function trainerPool() {
    return filtered.filter((e) => T.kind === "find" || e.p.region !== "ocean");
  }

  function startSession(mistakesOnly) {
    let pool = [];
    T.practice = false;
    if (mistakesOnly && T.mistakes.length) {
      const ids = new Set(T.mistakes.map((m) => m.id));
      pool = trainerPool().filter((e) => ids.has(e.id));
      T.practice = pool.length > 0;
    }
    if (!T.practice) pool = trainerPool();
    const limit = parseInt(el.session.value, 10) || 10;
    T.total = T.practice ? pool.length : Math.min(limit, pool.length);
    T.deck = shuffle(pool.slice()).slice(0, T.total);
    T.idx = 0; T.score = 0; T.done = 0; T.first = 0; T.second = 0; T.missed = 0;
    T.mistakes = []; T.finished = false; T.newRecord = false; T.target = null;
    clearMarks();
    nextQuestion();
  }

  function nextQuestion() {
    clearMarks();
    if (T.done >= T.total || T.idx >= T.deck.length) {
      T.finished = true;
      finishRecords();
      renderTrainer();
      return;
    }
    T.target = T.deck[T.idx++];
    T.attempts = 0; T.firstWrong = null; T.solved = false; T.feedback = null;
    T.disabled = new Set();
    T.options = T.kind === "country" ? buildOptions(T.target) : [];
    if (T.kind === "country") {
      setMark(T.target, "target");
      focusEntry(T.target, true);
    }
    renderTrainer();
  }

  function buildOptions(target) {
    const correct = target.p.countryLabel;
    const mine = new Set(target.p.countries || []);
    const seen = new Set([correct]);
    const same = [], other = [];
    ENTRIES.forEach((e) => {
      const label = e.p.countryLabel;
      if (seen.has(label) || e.p.region === "ocean") return;
      if ((e.p.countries || []).some((c) => mine.has(c))) return; // щоб не було двозначних відповідей
      seen.add(label);
      (e.p.region === target.p.region ? same : other).push(label);
    });
    const distractors = shuffle(same).concat(shuffle(other)).slice(0, 3);
    return shuffle([correct, ...distractors]);
  }

  function finishRecords() {
    const max = T.done * 2;
    const pct = max ? Math.round((T.score / max) * 100) : 0;
    if (T.done >= 5 && !T.practice) {
      const key = "best." + T.kind;
      const prev = parseInt(store.get(key, "0"), 10) || 0;
      if (pct > prev) { store.set(key, pct); T.newRecord = prev > 0; }
    }
  }

  function afterAnswerFeedback(type, html) {
    T.feedback = { type, html };
  }

  function recordCorrect() {
    T.solved = true;
    T.done += 1;
    const earned = T.attempts === 0 ? 2 : 1;
    T.score += earned;
    if (T.attempts === 0) T.first += 1;
    else {
      T.second += 1;
      T.mistakes.push(mkMistake(T.target, `з 2-ї спроби; помилка: «${T.firstWrong || "інший об'єкт"}»`));
    }
    return earned;
  }
  function recordFail(secondChoice) {
    T.solved = true;
    T.done += 1;
    T.missed += 1;
    T.mistakes.push(mkMistake(T.target, `спроба 1: «${T.firstWrong || "—"}», спроба 2: «${secondChoice}»`));
  }

  function clearWrongMarks() {
    marks.forEach((v, id) => {
      if (v !== "wrong") return;
      marks.delete(id);
      const o = BY_ID.get(id);
      if (o && Object.keys(o.layers).length) applyStyle(o);
    });
  }

  /* ---- відповідь кліком по карті ---- */
  function onTrainerMapPick(clicked) {
    if (T.kind !== "find" || !T.target || T.solved || T.finished) return;
    const t = T.target, tp = t.p;
    if (clicked === t) {
      const earned = recordCorrect();
      clearWrongMarks();
      setMark(t, "correct");
      afterAnswerFeedback("ok", `Правильно! Це <strong>${esc(tp.name)}</strong> (${esc(tp.countryLabel)}, ${esc(tp.system)}, ${esc(fmt(tp.heightM))} м). +${earned} б.`);
      renderTrainer();
      return;
    }
    T.attempts += 1;
    clearWrongMarks(); // попередню помилку знімаємо з карти
    setMark(clicked, "wrong");
    if (T.attempts === 1) {
      T.firstWrong = clicked.p.name;
      afterAnswerFeedback("warn", `Ви натиснули на <strong>${esc(clicked.p.name)}</strong>. Спробуйте ще! Підказка: система — <em>${esc(tp.system)}</em>, висота — <em>${esc(fmt(tp.heightM))} м</em>.`);
    } else {
      recordFail(clicked.p.name);
      setMark(t, "reveal");
      afterAnswerFeedback("err", `Не точно (ви обрали <strong>${esc(clicked.p.name)}</strong>). Правильна відповідь — <strong>${esc(tp.name)}</strong> (${esc(tp.countryLabel)}). Позначено на карті.`);
      focusEntry(t, true);
    }
    renderTrainer();
  }

  /* ---- відповідь вибором країни ---- */
  function onOption(label) {
    if (T.kind !== "country" || !T.target || T.solved || T.finished || T.disabled.has(label)) return;
    const tp = T.target.p;
    if (label === tp.countryLabel) {
      const earned = recordCorrect();
      afterAnswerFeedback("ok", `Правильно! <strong>${esc(tp.name)}</strong> — ${esc(tp.countryLabel)} (${esc(tp.system)}). +${earned} б.`);
    } else {
      T.attempts += 1;
      T.disabled.add(label);
      if (T.attempts === 1) {
        T.firstWrong = label;
        afterAnswerFeedback("warn", `Ні, це не «${esc(label)}». Спробуйте ще! Підказка: система — <em>${esc(tp.system)}</em>.`);
      } else {
        recordFail(label);
        afterAnswerFeedback("err", `Не точно. Правильна відповідь — <strong>${esc(tp.countryLabel)}</strong>.`);
      }
    }
    renderTrainer();
  }

  function skipQuestion() {
    if (T.solved || !T.target) return;
    const t = T.target, tp = t.p;
    T.solved = true;
    T.done += 1;
    T.missed += 1;
    T.mistakes.push(mkMistake(t, "пропущено"));
    setMark(t, "reveal");
    focusEntry(t, true);
    afterAnswerFeedback(
      "warn",
      T.kind === "find"
        ? `Підказка розкрита: <strong>${esc(tp.name)}</strong> (${esc(tp.countryLabel)}, ${esc(tp.system)}, ${esc(fmt(tp.heightM))} м).`
        : `Правильна відповідь: <strong>${esc(tp.countryLabel)}</strong>.`
    );
    renderTrainer();
  }

  function finishNow() {
    T.finished = true;
    finishRecords();
    clearMarks();
    renderTrainer();
  }

  /* ---- відображення ---- */
  function kindSwitchHtml() {
    return `<div class="seg" role="group" aria-label="Тип завдань">
      <button type="button" data-kind="find" class="${T.kind === "find" ? "active" : ""}" aria-pressed="${T.kind === "find"}">📍 Знайди на карті</button>
      <button type="button" data-kind="country" class="${T.kind === "country" ? "active" : ""}" aria-pressed="${T.kind === "country"}">🏳️ Яка країна?</button>
    </div>`;
  }
  function wireKindSwitch() {
    panelEl.querySelectorAll(".seg button").forEach((b) =>
      b.addEventListener("click", () => {
        const k = b.dataset.kind;
        if (k === T.kind || !confirmAbort()) return;
        T.kind = k;
        store.set("tkind", k);
        startSession(false);
      })
    );
  }

  function levelText(pct) {
    if (pct >= 90) return "Високий рівень — впевнене володіння географічною номенклатурою.";
    if (pct >= 70) return "Достатній рівень — добрі базові знання, варто повторити окремі об'єкти.";
    if (pct >= 45) return "Середній рівень — рекомендовано ще кілька тренувань із підказками.";
    return "Початковий рівень — радимо спершу опрацювати об'єкти у режимі «Довідник».";
  }

  function renderTrainer() {
    if (mode !== "trainer") return;
    if (T.finished) { renderSummary(); return; }
    if (!T.target) {
      panelEl.innerHTML = `<h2>Тренажер</h2>${kindSwitchHtml()}
        <p class="hint">Для обраних фільтрів немає об'єктів. Змініть регіон або тип об'єкта.</p>`;
      wireKindSwitch();
      return;
    }
    const t = T.target, tp = t.p;
    const q = Math.min(T.solved ? T.done : T.done + 1, T.total);
    const pct = T.total ? Math.round((T.done / T.total) * 100) : 0;
    const typeWord = (TYPE_LABEL[tp.category] || "").toLowerCase();

    const task = T.kind === "find"
      ? `<div class="task-label">Знайдіть на карті (${esc(typeWord)}):</div>
         <div class="task-target">${esc(tp.name)}</div>
         <div class="task-meta">Регіон: ${esc(tp.regionLabel)}</div>`
      : `<div class="task-label">У якій країні розташований (${esc(typeWord)})?</div>
         <div class="task-target">${esc(tp.name)}</div>
         <div class="task-meta">Об'єкт позначено на карті</div>`;

    const optionsHtml = T.kind === "country"
      ? `<div class="options-grid">${T.options.map((o) => {
          const isCorrect = T.solved && o === tp.countryLabel;
          const isWrong = T.disabled.has(o);
          return `<button type="button" class="option-btn${isCorrect ? " correct" : isWrong ? " wrong" : ""}" data-opt="${esc(o)}" ${T.solved || isWrong ? "disabled" : ""}>${esc(o)}</button>`;
        }).join("")}</div>`
      : "";

    const action = T.solved
      ? `<button id="nextBtn" class="primary-btn" type="button">${T.done >= T.total ? "Переглянути підсумок" : "Наступне завдання →"}</button>`
      : `<button id="skipBtn" class="primary-btn" type="button">${T.kind === "find" ? "Не знаю — показати на карті" : "Не знаю — показати відповідь"}</button>`;

    panelEl.innerHTML = `
      <h2>Тренажер${T.practice ? " · повтор помилок" : ""}</h2>
      ${kindSwitchHtml()}
      <div class="trainer-score">
        <div class="score-row"><span>Бали: ${T.score}</span><span>Питання ${q}/${T.total}</span></div>
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${pct}"><span style="width:${pct}%"></span></div>
      </div>
      <div class="task-card">${task}</div>
      ${optionsHtml}
      ${T.feedback ? `<div class="feedback ${T.feedback.type}">${T.feedback.html}</div>` : ""}
      <div class="btn-stack">
        ${action}
        <button id="finishBtn" class="secondary-btn" type="button">Завершити та показати результат</button>
      </div>`;

    wireKindSwitch();
    panelEl.querySelectorAll(".option-btn").forEach((b) => b.addEventListener("click", () => onOption(b.dataset.opt)));
    const next = $("nextBtn"); if (next) next.addEventListener("click", nextQuestion);
    const skip = $("skipBtn"); if (skip) skip.addEventListener("click", skipQuestion);
    $("finishBtn").addEventListener("click", finishNow);
  }

  function renderSummary() {
    const max = T.done * 2;
    const pct = max ? Math.round((T.score / max) * 100) : 0;
    const best = parseInt(store.get("best." + T.kind, "0"), 10) || 0;

    const mistakesHtml = T.mistakes.length
      ? `<div class="stat-row"><strong>Об'єкти з помилками або пропусками (${T.mistakes.length}):</strong></div>
         <ul class="mistakes-list">${T.mistakes.map((m) =>
           `<li><strong>${esc(m.name)}</strong> (${esc(m.countryLabel)}) — ${esc(m.system)}, ${esc(fmt(m.heightM))} м <em>(${esc(m.reason)})</em></li>`).join("")}</ul>`
      : T.done
        ? `<div class="feedback ok">Усі завдання виконано без пропусків і зайвих спроб! 🎉</div>`
        : `<div class="feedback warn">Жодного завдання не виконано.</div>`;

    panelEl.innerHTML = `
      <h2>Результат${T.practice ? " (робота над помилками)" : ""}</h2>
      <div class="summary-box">
        <div class="summary-main">${T.score} з ${max} балів (${pct}%)</div>
        <div class="stat-row"><strong>Виконано завдань:</strong> ${T.done} із ${T.total}</div>
        <div class="stat-row"><strong>З першої спроби (+2 б.):</strong> ${T.first}</div>
        <div class="stat-row"><strong>З другої спроби (+1 б.):</strong> ${T.second}</div>
        <div class="stat-row"><strong>Пропущено / не знайдено (0 б.):</strong> ${T.missed}</div>
        ${best ? `<div class="stat-row"><strong>Найкращий результат:</strong> ${best}%${T.newRecord ? " — новий рекорд! 🏆" : ""}</div>` : ""}
        <div class="description-box">${esc(levelText(pct))}</div>
      </div>
      ${mistakesHtml}
      <div class="btn-stack">
        ${T.mistakes.length ? `<button id="practiceBtn" class="primary-btn" type="button">Робота над помилками (${T.mistakes.length})</button>` : ""}
        <button id="restartBtn" class="${T.mistakes.length ? "secondary-btn" : "primary-btn"}" type="button">Почати новий раунд</button>
        <button id="toGuideBtn" class="secondary-btn" type="button">Перейти до «Довідника»</button>
      </div>`;
    const pr = $("practiceBtn"); if (pr) pr.addEventListener("click", () => startSession(true));
    $("restartBtn").addEventListener("click", () => startSession(false));
    $("toGuideBtn").addEventListener("click", () => setMode("guide"));
  }

  /* =====================================================================
   *  Перемикання режимів і керування
   * ===================================================================== */
  function setMode(next) {
    if (mode === next) return;
    if (!confirmAbort()) return;
    mode = next;
    const guide = mode === "guide";
    el.guideBtn.classList.toggle("active", guide);
    el.trainerBtn.classList.toggle("active", !guide);
    el.guideBtn.setAttribute("aria-pressed", String(guide));
    el.trainerBtn.setAttribute("aria-pressed", String(!guide));
    el.labelField.hidden = !guide;
    el.sessionField.hidden = guide;
    tipEl.hidden = true;
    clearMarks();
    setHover(null);
    if (!guide) selected = null;
    restyleAll();
    refreshLabels();
    renderLegend();
    if (guide) renderGuideShell(); else startSession(false);
  }

  function restore(select, key, fallback) {
    const v = store.get(key, fallback);
    if ([...select.options].some((o) => o.value === v)) select.value = v;
  }
  restore(el.region, "region", "eurasia");
  restore(el.type, "type", "all");
  restore(el.basemap, "basemap", "physical");
  restore(el.labelMode, "labels", "names");
  restore(el.session, "session", "10");
  el.countries.checked = store.get("countries", "1") !== "0";

  // фільтри: змінюємо з підтвердженням, якщо в тренажері йде раунд
  function guardedSelect(select, onChange) {
    let prev = select.value;
    select.addEventListener("change", () => {
      if (!confirmAbort()) { select.value = prev; return; }
      prev = select.value;
      onChange();
    });
  }

  function onFilterChange() {
    store.set("region", el.region.value);
    store.set("type", el.type.value);
    clearMarks();
    applyFilters(true);
    if (mode === "trainer") startSession(false);
  }

  guardedSelect(el.region, onFilterChange);
  guardedSelect(el.type, onFilterChange);
  guardedSelect(el.session, () => {
    store.set("session", el.session.value);
    if (mode === "trainer") startSession(false);
  });
  el.basemap.addEventListener("change", () => { store.set("basemap", el.basemap.value); setBasemap(el.basemap.value); });
  el.labelMode.addEventListener("change", () => { store.set("labels", el.labelMode.value); refreshLabels(); });
  el.countries.addEventListener("change", () => { store.set("countries", el.countries.checked ? "1" : "0"); refreshLabels(); });
  el.guideBtn.addEventListener("click", () => setMode("guide"));
  el.trainerBtn.addEventListener("click", () => setMode("trainer"));

  $("zoomUkraineBtn").addEventListener("click", () => map.fitBounds(UKRAINE_BOUNDS, { padding: [10, 10], maxZoom: 7, animate: !REDUCED }));
  $("fitSelectionBtn").addEventListener("click", fitToFiltered);
  $("zoomWorldBtn").addEventListener("click", () => map.setView(WORLD_VIEW.center, WORLD_VIEW.zoom, { animate: !REDUCED }));

  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (mode === "guide" && selected) clearSelection();
    tipEl.hidden = true;
  });

  map.on("zoomend", restyleAll);
  map.on("moveend", refreshLabelsSoon);

  /* ---- змінна ширина правої панелі ---- */
  (function initResizer() {
    const workspace = $("workspace"), handle = $("splitResizer");
    if (!workspace || !handle) return;
    const MIN = 280, MAX_RATIO = 0.7;
    const isMobile = () => window.innerWidth <= 900;
    const apply = (px) => {
      const max = Math.max(MIN, workspace.clientWidth * MAX_RATIO);
      const w = Math.max(MIN, Math.min(max, px));
      workspace.style.setProperty("--side-w", w + "px");
      return w;
    };
    const saved = parseInt(store.get("sidew", "0"), 10);
    if (saved && !isMobile()) apply(saved);

    let dragging = false;
    const move = (clientX) => {
      const rect = workspace.getBoundingClientRect();
      apply(rect.right - clientX - 14);
    };
    handle.addEventListener("pointerdown", (ev) => {
      if (isMobile()) return;
      dragging = true;
      handle.classList.add("dragging");
      handle.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    handle.addEventListener("pointermove", (ev) => { if (dragging) move(ev.clientX); });
    const stop = () => {
      if (!dragging) return;
      dragging = false;
      handle.classList.remove("dragging");
      const w = parseInt(getComputedStyle(workspace).getPropertyValue("--side-w"), 10);
      if (w) store.set("sidew", w);
      map.invalidateSize();
    };
    handle.addEventListener("pointerup", stop);
    handle.addEventListener("pointercancel", stop);
    handle.addEventListener("dblclick", () => {
      workspace.style.removeProperty("--side-w");
      store.set("sidew", 0);
      map.invalidateSize();
    });
    handle.addEventListener("keydown", (ev) => {
      if (ev.key !== "ArrowLeft" && ev.key !== "ArrowRight") return;
      const cur = parseInt(getComputedStyle(workspace).getPropertyValue("--side-w"), 10) || 390;
      store.set("sidew", apply(cur + (ev.key === "ArrowLeft" ? 24 : -24)));
      ev.preventDefault();
    });
  })();

  if (typeof ResizeObserver !== "undefined") {
    new ResizeObserver(debounce(() => { map.invalidateSize(); refreshLabels(); }, 80)).observe(mapEl);
  } else {
    window.addEventListener("resize", debounce(() => map.invalidateSize(), 100));
  }

  /* =====================================================================
   *  Старт
   * ===================================================================== */
  setBasemap(el.basemap.value);
  applyFilters(true);
  setTimeout(() => { map.invalidateSize(); refreshLabels(); }, 150);
})();
