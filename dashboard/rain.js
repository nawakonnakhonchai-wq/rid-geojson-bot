/* ส่วน "สถานการณ์ฝน 24 ชม." (ThaiWater)
 * - data/rain_latest.geojson : สถานีที่มีฝนล่าสุด (build_rain.py)
 * - data/rain_basin.json     : สรุปรายลุ่มน้ำ
 * - data/rain_history.json   : ย้อนหลังรายวัน (ทั้งประเทศ / ลุ่มน้ำ / รอบนิคม)
 * - data/ieat_estates.geojson: ตำแหน่งนิคมอุตสาหกรรม
 */
(() => {
  "use strict";
  const $ = id => document.getElementById(id);
  if (!$("rain")) return;
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (k === "style") e.style.cssText = v; else e.setAttribute(k, v); }
    for (const k of kids) if (k != null) e.append(k);
    return e;
  };
  const sv = (tag, attrs = {}) => { const e = document.createElementNS("http://www.w3.org/2000/svg", tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; };
  const cssVar = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const fmt = (v, d = 1) => (v == null || isNaN(v)) ? "–" : Number(v).toLocaleString("th-TH", { minimumFractionDigits: d, maximumFractionDigits: d });
  const nf = v => Number(v).toLocaleString("th-TH");
  const thDate = iso => new Date(iso + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
  const thTime = s => s ? new Date(s.replace(" ", "T") + ":00+07:00").toLocaleString("th-TH", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Bangkok" }) + " น." : "–";
  const store = {
    get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } },
  };
  const dotEl = c => { const d = el("i", { class: "dot" }); d.style.background = c; return d; };
  const kmBetween = (a, b) => {
    const rad = x => x * Math.PI / 180, dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
    return 2 * 6371 * Math.asin(Math.sqrt(h));
  };
  const fmtKm = k => `${fmt(k, k < 10 ? 1 : 0)} กม.`;

  // เกณฑ์ฝน 24 ชม. กรมอุตุนิยมวิทยา (มม.)
  const LV = [
    { key: "vheavy", label: "ฝนหนักมาก", range: "> 90", min: 90.1, css: "--s-flood", r: 8 },
    { key: "heavy", label: "ฝนหนัก", range: "35.1–90", min: 35.1, css: "--s-high", r: 6.5 },
    { key: "moderate", label: "ฝนปานกลาง", range: "10.1–35", min: 10.1, css: "--s-normal", r: 5 },
    { key: "light", label: "ฝนเล็กน้อย", range: "0.1–10", min: 0.1, css: "--r-light", r: 3.5 },
  ];
  const NONE = { key: "none", label: "ไม่มีฝน", range: "0", min: 0, css: "--s-na", r: 3 };
  const lvOf = mm => (mm == null ? NONE : LV.find(l => mm >= l.min) || NONE);
  const col = l => cssVar(l.css);
  const RANK = { none: 0, light: 1, moderate: 2, heavy: 3, vheavy: 4 };

  const tip = $("tip");
  function showTip(evt, title, rows) {
    tip.replaceChildren(el("div", { class: "t" }, title));
    for (const r of rows) {
      const lab = el("span");
      if (r.color) { const k = el("i", { class: "k" }); k.style.background = r.color; lab.append(k); }
      lab.append(r.label);
      tip.append(el("div", { class: "r" }, lab, el("b", {}, r.value)));
    }
    tip.hidden = false;
    tip.style.left = Math.min(evt.clientX + 14, innerWidth - tip.offsetWidth - 8) + "px";
    tip.style.top = Math.min(evt.clientY + 14, innerHeight - tip.offsetHeight - 8) + "px";
  }
  const hideTip = () => { tip.hidden = true; };

  const R = {
    pts: [], meta: null, basins: [], names: {}, hist: null, est: [],
    basin: store.get("rid-rain-basin") || "", minLv: "", km: +(store.get("rid-rain-km") || 20),
    sel: null, map: null, layer: null, indLayer: null, indOn: store.get("rid-rain-ind") !== "0",
    hScope: store.get("rid-rain-hscope") || "", hMetric: store.get("rid-rain-hmetric") || "mean", hRange: store.get("rid-rain-hrange") || "30",
  };
  const inScope = p => (!R.basin || String(p.b) === R.basin);
  const basinName = code => R.names[code] || `ลุ่มน้ำ ${code}`;

  /* ---------- แผนที่ ---------- */
  const TH_BOUNDS = [[5.6, 97.4], [20.4, 105.6]];
  const ESRI = "https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/";
  function setTiles() {
    const m = R.map, tone = document.documentElement.dataset.theme === "light" ? "Light" : "Dark";
    (m._tiles || []).forEach(t => t.remove());
    const opt = { maxZoom: 16, maxNativeZoom: 16 };
    m._tiles = [
      L.tileLayer(`${ESRI}World_${tone}_Gray_Base/MapServer/tile/{z}/{y}/{x}`, { ...opt, attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a>, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> | ฝน: ThaiWater (สสน.)' }),
      L.tileLayer(`${ESRI}World_${tone}_Gray_Reference/MapServer/tile/{z}/{y}/{x}`, { ...opt, pane: "overlayPane" }),
    ];
    m._tiles.forEach(t => t.addTo(m));
    m._tiles[1].bringToBack();
  }
  function makeMap() {
    if (typeof L === "undefined") { $("rainMap").replaceChildren(el("div", { class: "msg" }, "โหลดแผนที่ไม่สำเร็จ")); return; }
    R.map = L.map("rainMap", { scrollWheelZoom: false, zoomSnap: 0.5, preferCanvas: true }).fitBounds(TH_BOUNDS);
    setTiles();
    R.layer = L.layerGroup().addTo(R.map);
    const lg = $("rainLegend"), ctl = L.control({ position: "topright" });
    ctl.onAdd = () => { lg.classList.add("map-legend"); L.DomEvent.disableClickPropagation(lg); L.DomEvent.disableScrollPropagation(lg); return lg; };
    ctl.addTo(R.map);
  }
  function stTip(p) {
    const l = lvOf(p.r), c = col(l);
    const badge = el("span", { class: "mt-badge" }, dotEl(c), l.label); badge.style.setProperty("--c", c);
    const foot = [["ฝน 1 ชม. ล่าสุด", p.h == null ? "–" : fmt(p.h) + " มม."], ["ลุ่มน้ำ", basinName(p.b)], ["หน่วยงาน", p.ag || "–"], ["เวลาวัด", thTime(p.t)]];
    return el("div", { class: "mt" },
      el("div", { class: "mt-head" }, el("div", { class: "mt-name" }, p.n || "สถานีวัดฝน"), badge),
      el("div", { class: "mt-sub" }, [p.a && "อ." + p.a, p.p && "จ." + p.p].filter(Boolean).join(" ")),
      el("div", { class: "mt-row" }, el("div", { class: "mt-big" }, fmt(p.r), el("small", {}, " มม."), el("span", { class: "mt-unit" }, "ฝนสะสม 24 ชม."))),
      el("div", { class: "mt-foot" }, ...foot.map(([k, v]) => el("div", {}, el("span", {}, k), el("b", {}, v)))));
  }
  function renderMap(fit) {
    if (!R.map) return;
    R.layer.clearLayers();
    const ring = cssVar("--card"), minR = R.minLv ? RANK[R.minLv] : 0;
    const pts = R.pts.filter(p => inScope(p) && RANK[lvOf(p.r).key] >= minR).sort((a, b) => a.r - b.r);
    for (const p of pts) {
      const l = lvOf(p.r);
      L.circleMarker([p.lat, p.lon], { radius: l.r, color: ring, weight: 1, fillColor: col(l), fillOpacity: .95 })
        .bindTooltip(() => stTip(p), { direction: "top", offset: [0, -8], className: "map-tip", opacity: 1 })
        .addTo(R.layer);
    }
    if (R.sel) {
      L.circle([R.sel.lat, R.sel.lon], { radius: R.km * 1000, color: cssVar("--ind") || "#a78bfa", weight: 1.5, dashArray: "6 6", fillOpacity: .05, interactive: false }).addTo(R.layer);
    }
    $("rainCount").textContent = `${nf(pts.length)} สถานีมีฝน`;
    if (fit && R.sel) R.map.fitBounds(L.latLng(R.sel.lat, R.sel.lon).toBounds(R.km * 2000 + 4000), { padding: [20, 20] });
    else if (fit && pts.length && R.basin) R.map.fitBounds(L.latLngBounds(pts.map(p => [p.lat, p.lon])), { padding: [20, 20], maxZoom: 10 });
    else if (fit && !R.basin) R.map.fitBounds(TH_BOUNDS);
  }
  function renderLegend() {
    const box = $("rainLegend"), scope = R.pts.filter(inScope);
    box.replaceChildren(el("div", { class: "lg-head" }, "ฝนสะสม 24 ชม. (มม.)"),
      ...LV.map(l => el("span", { class: "lg-item" }, dotEl(col(l)), l.label, el("span", { class: "lg-r" }, l.range + " · " + nf(scope.filter(p => lvOf(p.r) === l).length)))));
  }
  function estIcon(level) {
    const badge = level && RANK[level.key] >= 2 ? `<i class="ind-badge" style="background:${col(level)}"></i>` : "";
    return L.divIcon({ className: "ind-marker", iconSize: [22, 22], iconAnchor: [11, 11],
      html: `<span class="ind-ic rain-ind"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M3 21V10l5 3V10l5 3V10l5 3V4h3v17H3z"/></svg>${badge}</span>` });
  }
  function renderEstLayer() {
    if (!R.map) return;
    if (R.indLayer) R.indLayer.remove();
    R.indLayer = L.layerGroup(R.est.map(e => L.marker([e.lat, e.lon], { icon: estIcon(e.best ? lvOf(e.best.p.r) : null), title: e.name, keyboard: true })
      .bindTooltip(() => `นิคมฯ ${e.name}<br>${e.best ? `ฝนสูงสุดในรัศมี ${R.km} กม.: <b>${fmt(e.best.p.r)} มม.</b>` : `ไม่มีฝนในรัศมี ${R.km} กม.`}`, { direction: "top", offset: [0, -10] })
      .on("click", () => selectEst(e))));
    if (R.indOn) R.indLayer.addTo(R.map);
    $("rainIndBtn").classList.toggle("on", R.indOn);
  }

  /* ---------- ภาพรวม ---------- */
  function renderKpis() {
    const scope = R.pts.filter(inScope);
    const b = R.basin ? R.basins.find(x => String(x.code) === R.basin) : null;
    const total = b ? b.n : (R.meta.stations || 0);
    const cnt = l => scope.filter(p => lvOf(p.r) === l).length;
    const top = scope.reduce((m, p) => (!m || p.r > m.r ? p : m), null);
    const head = el("div", { class: "ov-head" },
      el("div", {}, el("div", { class: "ov-big" }, nf(scope.length), el("small", {}, ` / ${nf(total)} สถานีมีฝน`)),
        el("div", { class: "muted" }, R.basin ? "ลุ่มน้ำ" + basinName(R.basin) : "ทั้งประเทศ")),
      el("div", { class: "ov-side muted" }, top ? el("span", {}, "สูงสุด ", el("b", { style: "color:var(--text)" }, fmt(top.r) + " มม."), el("br"), `${top.n} จ.${top.p}`) : "ไม่มีฝน"));
    const bar = el("div", { class: "ov-bar", role: "img", "aria-label": LV.map(l => `${l.label} ${cnt(l)}`).join(", ") });
    const dry = Math.max(0, total - scope.length);
    for (const l of [...LV].reverse().concat(NONE)) {
      const c = l === NONE ? dry : cnt(l); if (!c) continue;
      const seg = el("i", { class: "seg" + (R.minLv && RANK[l.key] < RANK[R.minLv] ? " dim" : "") });
      seg.style.flexGrow = c; seg.style.background = col(l);
      seg.addEventListener("pointermove", e => showTip(e, l.label, [{ label: "จำนวน", value: `${nf(c)} สถานี (${total ? Math.round(c / total * 100) : 0}%)`, color: col(l) }]));
      seg.addEventListener("pointerleave", hideTip);
      bar.append(seg);
    }
    const grid = el("div", { class: "ov-grid" });
    for (const l of LV) {
      const on = R.minLv === l.key;
      const btn = el("button", { type: "button", class: "ov-st" + (on ? " on" : "") + (R.minLv && !on ? " dim" : ""), "aria-pressed": on ? "true" : "false", title: `${l.range} มม. — กดเพื่อแสดงตั้งแต่ระดับนี้ขึ้นไปบนแผนที่` });
      btn.style.setProperty("--c", col(l));
      btn.append(el("div", { class: "lab" }, dotEl(col(l)), l.label.replace(/^ฝน/, "")), el("div", { class: "cnt" }, nf(cnt(l))), el("div", { class: "pc" }, l.range + " มม."));
      btn.addEventListener("click", () => { R.minLv = on ? "" : l.key; renderKpis(); renderMap(false); });
      grid.append(btn);
    }
    const topN = [...scope].sort((a, b) => b.r - a.r).slice(0, 5);
    const topBox = el("div", { class: "rain-top" }, el("div", { class: "ind-sec-h" }, "สถานีฝนสูงสุด 5 อันดับ"));
    for (const p of topN) {
      const l = lvOf(p.r);
      const b = el("button", { type: "button", class: "ind-row" }, dotEl(col(l)), el("span", { class: "n" }, `${p.n} · จ.${p.p}`), el("b", {}, fmt(p.r) + " มม."));
      b.addEventListener("click", () => { if (R.map) { R.map.setView([p.lat, p.lon], 11); $("rainmapcard").scrollIntoView({ behavior: "smooth", block: "center" }); } });
      topBox.append(b);
    }
    $("rainKpis").replaceChildren(head, bar, grid, topN.length ? topBox : null);
    $("rainScope").textContent = `ณ ${thTime(R.meta.observed)}`;
  }

  /* ---------- นิคมฯ ---------- */
  function calcEst() {
    for (const e of R.est) {
      const near = R.pts.filter(p => Math.abs(p.lat - e.lat) < R.km / 90 && Math.abs(p.lon - e.lon) < R.km / 90)
        .map(p => ({ p, km: kmBetween(e, p) })).filter(x => x.km <= R.km).sort((a, b) => b.p.r - a.p.r);
      e.near = near; e.best = near[0] || null;
    }
  }
  function renderEst() {
    const box = $("rainEst");
    if (!R.est.length) { box.replaceChildren(el("div", { class: "msg" }, "ไม่มีข้อมูลตำแหน่งนิคม")); return; }
    const wet = R.est.filter(e => e.best).sort((a, b) => b.best.p.r - a.best.p.r);
    const warn = wet.filter(e => RANK[lvOf(e.best.p.r).key] >= 3).length;
    $("rainEstNote").textContent = `รัศมี ${R.km} กม. · ${warn ? `⚠ ฝนหนัก ${nf(warn)} นิคม · ` : ""}มีฝน ${nf(wet.length)}/${nf(R.est.length)} นิคม`;
    if (!wet.length) { box.replaceChildren(el("div", { class: "msg" }, `✓ ไม่มีสถานีที่มีฝนในรัศมี ${R.km} กม. รอบนิคมใดเลย`)); return; }
    box.replaceChildren(...wet.map(e => {
      const l = lvOf(e.best.p.r);
      const b = el("button", { type: "button", class: "pitem" + (R.sel === e ? " on" : "") },
        el("div", {},
          el("div", { class: "rg" }, `${e.ops || "นิคมอุตสาหกรรม"} · ${nf(e.near.length)} สถานีมีฝนในรัศมี`),
          el("div", { class: "nm" }, "นิคมฯ " + e.name),
          el("div", { class: "ds" }, dotEl(col(l)), `${l.label} · ${e.best.p.n} ห่าง ${fmtKm(e.best.km)}`)),
        el("div", { class: "tp" }, fmt(e.best.p.r), el("small", {}, "มม./24 ชม.")));
      b.style.setProperty("--c", col(l));
      if (RANK[l.key] >= 3) b.classList.add("rain-warn");
      b.addEventListener("click", () => selectEst(e, true));
      return b;
    }));
  }
  function selectEst(e, scroll) {
    R.sel = R.sel === e ? null : e;
    if (R.sel && R.basin) { R.basin = ""; $("rBasin").value = ""; store.set("rid-rain-basin", ""); renderKpis(); renderLegend(); }
    renderEst(); renderMap(true);
    if (R.sel && R.hist && R.hist.estates && R.hist.estates[e.name]) { R.hScope = "e:" + e.name; $("rHistScope").value = R.hScope; renderHist(); }
    if (scroll && R.sel) $("rainmapcard").scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* ---------- ลุ่มน้ำ ---------- */
  function renderBasins() {
    const box = $("rainBasins"), key = $("rBasinSort").value;
    const rows = R.basins.filter(b => b.n > 0 && b.code !== 99).map(b => ({ ...b, wetPct: b.n ? b.wet / b.n * 100 : 0 }))
      .sort((a, b) => key === "max" ? b.max - a.max : key === "wet" ? b.wetPct - a.wetPct : b.mean - a.mean);
    if (!rows.length) { box.replaceChildren(el("div", { class: "msg" }, "ไม่มีข้อมูลลุ่มน้ำ")); return; }
    const w = Math.max(300, box.clientWidth || 640), wide = w >= 700, rowH = 32, top = 6;
    const labW = Math.min(wide ? 230 : 130, w * 0.34), valW = wide ? 250 : 76, barW = w - labW - valW - 10;
    const svg = sv("svg", { viewBox: `0 0 ${w} ${top + rows.length * rowH}`, role: "img", "aria-label": "ฝนรายลุ่มน้ำ" });
    const text = cssVar("--text"), muted = cssVar("--muted");
    rows.forEach((b, i) => {
      const y = top + i * rowH, g = sv("g", { tabindex: 0, class: "rb-row" + (R.basin === String(b.code) ? " on" : "") });
      g.append(sv("rect", { class: "hit", x: 0, y, width: w, height: rowH, rx: 8, fill: R.basin === String(b.code) ? cssVar("--tile") : "transparent" }));
      const lab = sv("text", { x: labW - 10, y: y + rowH / 2 + 4, "text-anchor": "end", style: `fill:${text}` });
      lab.textContent = b.name; g.append(lab);
      const parts = [["vheavy", b.vheavy], ["heavy", b.heavy], ["moderate", b.moderate], ["light", b.wet - b.moderate - b.heavy - b.vheavy], ["none", b.n - b.wet]];
      let x = labW;
      for (const [k, c] of parts) {
        if (c <= 0) continue;
        const ww = c / b.n * barW, l = k === "none" ? NONE : LV.find(v => v.key === k);
        g.append(sv("rect", { x, y: y + 9, width: Math.max(1, ww - 1), height: rowH - 18, rx: 2, fill: col(l), opacity: k === "none" ? .45 : 1 }));
        x += ww;
      }
      const val = sv("text", { x: labW + barW + 12, y: y + rowH / 2 + 4, style: `fill:${text};font-weight:700` });
      val.textContent = fmt(b.mean) + (wide ? "" : ""); g.append(val);
      if (wide) {
        const note = sv("text", { x: labW + barW + 60, y: y + rowH / 2 + 4, style: `fill:${muted}` });
        note.textContent = `มม. เฉลี่ย · สูงสุด ${fmt(b.max)} · มีฝน ${Math.round(b.wetPct)}%`; g.append(note);
      }
      const rowsTip = () => [
        { label: "ฝนเฉลี่ย (ทุกสถานี)", value: fmt(b.mean) + " มม." },
        { label: "สูงสุด", value: `${fmt(b.max)} มม.${b.maxName ? ` · ${b.maxName} จ.${b.maxProv}` : ""}`, color: col(lvOf(b.max)) },
        { label: "สถานีมีฝน", value: `${nf(b.wet)} / ${nf(b.n)} (${Math.round(b.wetPct)}%)` },
        ...LV.map(l => ({ label: l.label, value: nf(l.key === "light" ? b.wet - b.moderate - b.heavy - b.vheavy : b[l.key]) + " สถานี", color: col(l) })),
      ];
      const pick = () => { setBasin(R.basin === String(b.code) ? "" : String(b.code)); $("rainmapcard").scrollIntoView({ behavior: "smooth", block: "center" }); };
      g.addEventListener("pointermove", e => showTip(e, "ลุ่มน้ำ" + b.name, rowsTip()));
      g.addEventListener("pointerleave", hideTip);
      g.addEventListener("click", pick);
      g.addEventListener("keydown", e => { if (e.key === "Enter") pick(); });
      svg.append(g);
    });
    box.replaceChildren(svg);
  }
  function setBasin(code) {
    R.basin = code; $("rBasin").value = code; store.set("rid-rain-basin", code);
    if (code) R.sel = null;
    renderKpis(); renderLegend(); renderMap(true); renderBasins(); renderEst();
    if (R.hist && R.hist.basins && R.hist.basins[code]) { R.hScope = "b:" + code; $("rHistScope").value = R.hScope; renderHist(); }
  }

  /* ---------- ย้อนหลัง ---------- */
  function niceTicks(hi, n = 4) {
    const step0 = hi / n || 1, mag = Math.pow(10, Math.floor(Math.log10(step0)));
    const step = [1, 2, 2.5, 5, 10].map(k => k * mag).find(s => s >= step0);
    const out = []; for (let v = 0; v <= Math.ceil(hi / step) * step + 1e-9; v += step) out.push(+v.toFixed(6));
    return out;
  }
  function histSeries() {
    const h = R.hist, s = R.hScope, m = R.hMetric;
    if (s.startsWith("e:")) {
      const n = s.slice(2);
      return { vals: (h.estates || {})[n] || [], label: `ฝนสูงสุดในรัศมี ${h.radius_km || 20} กม. รอบนิคมฯ ${n}`, unit: "มม.", mm: true };
    }
    const src = s.startsWith("b:") ? (h.basins || {})[s.slice(2)] : h.national;
    const where = s.startsWith("b:") ? "ลุ่มน้ำ" + ((h.basins[s.slice(2)] || {}).name || "") : "ทั้งประเทศ";
    if (!src) return { vals: [], label: where, unit: "", mm: true };
    if (m === "wet") {
      const vals = s.startsWith("b:") ? src.wet : src.wet.map((v, i) => src.n[i] ? Math.round(v / src.n[i] * 100) : null);
      return { vals, label: `% สถานีที่มีฝน · ${where}`, unit: "%", mm: false };
    }
    return { vals: src[m] || [], label: `${m === "max" ? "ฝนสูงสุด" : "ฝนเฉลี่ย"} · ${where}`, unit: "มม.", mm: true };
  }
  function renderHist() {
    const box = $("rainHist"), h = R.hist;
    if (!h || !h.dates || !h.dates.length) { box.replaceChildren(el("div", { class: "msg" }, "ยังไม่มีข้อมูลย้อนหลัง (เริ่มเก็บวันละครั้ง หลัง 08:00 น.)")); return; }
    const isEst = R.hScope.startsWith("e:");
    $("rHistMetric").hidden = isEst;
    const ser = histSeries();
    const n = R.hRange === "all" ? h.dates.length : Math.min(h.dates.length, +R.hRange);
    const dates = h.dates.slice(-n), vals = ser.vals.slice(-n);
    const W = Math.max(300, box.clientWidth || 640), H = 250, P = { l: 44, r: 12, t: 14, b: 26 };
    const vmax = Math.max(ser.mm ? 10 : 10, ...vals.filter(v => v != null));
    const ticks = niceTicks(ser.unit === "%" ? Math.min(100, vmax) : vmax);
    const top = ticks[ticks.length - 1];
    const slot = (W - P.l - P.r) / dates.length, bw = Math.max(2, Math.min(26, slot * .72));
    const x = i => P.l + slot * i + slot / 2, y = v => H - P.b - v / top * (H - P.t - P.b);
    const svg = sv("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": ser.label });
    for (const v of ticks) {
      svg.append(sv("line", { class: v === 0 ? "baseline" : "gridline", x1: P.l, x2: W - P.r, y1: y(v), y2: y(v) }));
      const t = sv("text", { x: P.l - 6, y: y(v) + 4, "text-anchor": "end" }); t.textContent = nf(v) + (ser.unit === "%" ? "%" : ""); svg.append(t);
    }
    if (ser.mm && !(R.hMetric === "mean" && !isEst)) {
      for (const l of [LV[1], LV[0]]) if (l.min < top) {
        svg.append(sv("line", { x1: P.l, x2: W - P.r, y1: y(l.min), y2: y(l.min), stroke: col(l), "stroke-width": 1, "stroke-dasharray": "4 3" }));
        const t = sv("text", { x: W - P.r - 2, y: y(l.min) - 4, "text-anchor": "end", style: `fill:${col(l)}` }); t.textContent = l.label; svg.append(t);
      }
    }
    let lastLab = -1e9;
    dates.forEach((d, i) => {
      const v = vals[i];
      if (v != null) {
        const c = ser.mm ? col(lvOf(v)) : cssVar("--blue");
        svg.append(sv("rect", { x: x(i) - bw / 2, y: y(Math.min(v, top)), width: bw, height: Math.max(v > 0 ? 1.5 : 0, y(0) - y(Math.min(v, top))), rx: Math.min(3, bw / 3), fill: ser.mm && v < 0.1 ? cssVar("--s-na") : c }));
      }
      if (x(i) - lastLab >= 58 && x(i) < W - P.r - 20) {
        lastLab = x(i);
        const t = sv("text", { x: x(i), y: H - 8, "text-anchor": "middle" });
        t.textContent = new Date(d + "T00:00:00").toLocaleDateString("th-TH", { day: "numeric", month: "short" }); svg.append(t);
      }
    });
    const hit = sv("rect", { x: P.l, y: 0, width: W - P.l - P.r, height: H, fill: "transparent" });
    const hl = sv("rect", { y: P.t, height: H - P.t - P.b, width: slot, fill: cssVar("--muted"), opacity: .12, visibility: "hidden" });
    svg.insertBefore(hl, svg.firstChild);
    hit.addEventListener("pointermove", evt => {
      const r = svg.getBoundingClientRect(), px = (evt.clientX - r.left) * (W / r.width);
      const i = Math.max(0, Math.min(dates.length - 1, Math.floor((px - P.l) / slot)));
      hl.setAttribute("x", P.l + slot * i); hl.setAttribute("visibility", "visible");
      const v = vals[i];
      showTip(evt, thDate(dates[i]), [{ label: ser.label.split(" · ")[0], value: v == null ? "ไม่มีข้อมูล" : fmt(v, ser.unit === "%" ? 0 : 1) + " " + ser.unit, color: v == null ? null : ser.mm ? col(lvOf(v)) : cssVar("--blue") }]);
    });
    hit.addEventListener("pointerleave", () => { hl.setAttribute("visibility", "hidden"); hideTip(); });
    svg.append(hit);
    box.replaceChildren(svg);
    const ok = vals.filter(v => v != null);
    const sum = ok.reduce((a, b) => a + b, 0), maxI = vals.indexOf(Math.max(...ok));
    $("rainHistTitle").textContent = "ฝนย้อนหลังรายวัน";
    $("rainHistSum").replaceChildren(ser.label + ` · ${dates.length} วัน`,
      ok.length && ser.mm ? el("span", {}, " · สูงสุด ", el("b", {}, `${fmt(vals[maxI])} มม.`), ` (${thDate(dates[maxI])})`) : "",
      ok.length && isEst ? el("span", {}, ` · ฝนหนักขึ้นไป `, el("b", {}, nf(ok.filter(v => v >= 35.1).length)), " วัน") : "");
    $("rainHistLegend").replaceChildren(...(ser.mm ? LV.slice().reverse() : []).map(l => { const i = el("i", { class: "sw" }); i.style.background = col(l); return el("span", {}, i, `${l.label} (${l.range})`); }),
      el("span", { class: "muted" }, "ค่าวันที่ = ฝน 24 ชม. ถึงเช้าวันนั้น (บันทึกรอบแรกหลัง 08:00 น.)"));
  }
  function fillHistScope() {
    const h = R.hist, sel = $("rHistScope");
    const og = (label, items) => { const g = el("optgroup", { label }); items.forEach(([v, t]) => g.append(el("option", { value: v }, t))); return g; };
    const basins = Object.entries(h.basins || {}).filter(([c]) => c !== "99").sort((a, b) => a[1].name.localeCompare(b[1].name, "th"));
    const ests = Object.keys(h.estates || {}).sort((a, b) => a.localeCompare(b, "th"));
    sel.replaceChildren(el("option", { value: "" }, "ทั้งประเทศ"),
      og("ลุ่มน้ำ", basins.map(([c, b]) => ["b:" + c, "ลุ่มน้ำ" + b.name])),
      og(`รอบนิคมฯ (รัศมี ${h.radius_km || 20} กม.)`, ests.map(n => ["e:" + n, "นิคมฯ " + n])));
    if (![...sel.options].some(o => o.value === R.hScope)) R.hScope = "";
    sel.value = R.hScope;
  }

  /* ---------- โหลด ---------- */
  const seg = (attr, val) => document.querySelectorAll(`[${attr}]`).forEach(b => b.classList.toggle("on", b.getAttribute(attr) === String(val)));
  async function load(isRefresh = false) {
    const bust = isRefresh ? "?t=" + Date.now() : "?t=" + Math.floor(Date.now() / 300000);
    const fOpt = isRefresh ? { cache: "no-store" } : undefined;
    const get = u => fetch(u + bust, fOpt).then(r => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); });
    let gj;
    try { gj = await get("data/rain_latest.geojson"); }
    catch (e) {
      if (!isRefresh) {
        $("rainKpis").replaceChildren(el("div", { class: "msg" }, "ยังไม่มีข้อมูลฝน (รอบอัปเดตถัดไปของบอท)"));
        $("rainUpdated").textContent = "ยังไม่มีข้อมูล"; ["rainEst", "rainBasins", "rainHist"].forEach(id => $(id).replaceChildren());
      }
      return;
    }
    R.meta = gj; R.names = gj.basins || {};
    R.pts = gj.features.map(f => ({ ...f.properties, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
    $("rainUpdated").textContent = `ข้อมูล ณ ${thTime(gj.observed)} · ThaiWater`;
    const [bas, est, hist] = await Promise.all([
      get("data/rain_basin.json").catch(() => null),
      isRefresh && R.est ? Promise.resolve(null) : get("data/ieat_estates.geojson").catch(() => null),
      get("data/rain_history.json").catch(() => null)]);
    R.basins = bas ? bas.basins : [];
    for (const b of R.basins) R.names[b.code] = R.names[b.code] || b.name;
    const codes = R.basins.filter(b => b.code !== 99).sort((a, b) => a.name.localeCompare(b.name, "th"));
    const selB = $("rBasin");
    while (selB.options.length > 1) selB.remove(1);
    selB.append(...codes.map(b => el("option", { value: String(b.code) }, `ลุ่มน้ำ${b.name} (${nf(b.wet)}/${nf(b.n)})`)));
    if (!codes.some(b => String(b.code) === R.basin)) R.basin = "";
    selB.value = R.basin;
    if (est) R.est = est.features.map(f => ({ name: f.properties.name, ops: f.properties.operations, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
    else if (!R.est) R.est = [];
    R.hist = hist;
    if (hist && !isRefresh) fillHistScope();
    seg("data-r-km", R.km); seg("data-rh-metric", R.hMetric); seg("data-rh-range", R.hRange);
    if (!R.map) makeMap();
    calcEst();
    renderKpis(); renderLegend(); renderMap(!isRefresh && R.basin !== ""); renderEstLayer(); renderEst(); renderBasins(); renderHist();
  }

  $("rBasin").addEventListener("change", () => { setBasin($("rBasin").value); $("rBasin").blur(); });
  $("rBasinSort").addEventListener("change", renderBasins);
  document.querySelectorAll("[data-r-km]").forEach(b => b.addEventListener("click", () => {
    R.km = +b.dataset.rKm; store.set("rid-rain-km", String(R.km)); seg("data-r-km", R.km);
    if (!R.pts) return; calcEst(); renderEst(); renderEstLayer(); renderMap(!!R.sel);
  }));
  $("rainIndBtn").addEventListener("click", () => { R.indOn = !R.indOn; store.set("rid-rain-ind", R.indOn ? "1" : "0"); renderEstLayer(); });
  $("rHistScope").addEventListener("change", () => { R.hScope = $("rHistScope").value; store.set("rid-rain-hscope", R.hScope); renderHist(); });
  document.querySelectorAll("[data-rh-metric]").forEach(b => b.addEventListener("click", () => { R.hMetric = b.dataset.rhMetric; store.set("rid-rain-hmetric", R.hMetric); seg("data-rh-metric", R.hMetric); renderHist(); }));
  document.querySelectorAll("[data-rh-range]").forEach(b => b.addEventListener("click", () => { R.hRange = b.dataset.rhRange; store.set("rid-rain-hrange", R.hRange); seg("data-rh-range", R.hRange); renderHist(); }));
  // เปลี่ยนธีม: วาดใหม่ด้วยสีของธีมนั้น
  document.querySelectorAll("[data-theme-btn]").forEach(b => b.addEventListener("click", () => setTimeout(() => {
    if (!R.meta) return; if (R.map) setTiles(); renderKpis(); renderLegend(); renderMap(false); renderEstLayer(); renderEst(); renderBasins(); renderHist();
  }, 0)));
  let rz, lastW = innerWidth;
  addEventListener("resize", () => { clearTimeout(rz); rz = setTimeout(() => { if (innerWidth === lastW || !R.meta) return; lastW = innerWidth; renderBasins(); renderHist(); }, 200); });

  window.ridRefreshRain = () => load(true);
  window.RID_RAIN_FS = {
    state: () => R,
    map: () => R.map,
    inScope, basinName, lvOf, col, fmt,
    setBasin: v => { setBasin(v); window.dispatchEvent(new CustomEvent("rid-fs-update")); },
    toggleInd: () => { $("rainIndBtn")?.click(); window.dispatchEvent(new CustomEvent("rid-fs-update")); },
    selectPt: p => {
      if (!p || !R.map) return;
      R.selPt = p;
      R.map.flyTo([p.lat, p.lon], Math.max(R.map.getZoom(), 9.5), { duration: .6 });
      window.dispatchEvent(new CustomEvent("rid-fs-update"));
    },
    focusTH: () => { if (R.map) R.map.fitBounds(TH_BOUNDS); },
  };
  load().then(() => window.dispatchEvent(new CustomEvent("rid-fs-update"))).catch(err => { console.error(err); $("rainKpis").replaceChildren(el("div", { class: "msg" }, "โหลดข้อมูลฝนไม่สำเร็จ")); });
})();
