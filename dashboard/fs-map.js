(() => {
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const stCol = st => (st && st.css ? `var(${st.css})` : (st && st.color) || "#2f80ed");
  const CHEV_SVG = '<svg class="rfs-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  function mountDropdown(slot, { label, options, value, alignRight, searchable, onChange }) {
    if (!slot) return;
    const cur = options.find(o => o.value === value) || options[0] || { value: "", label: "ทั้งหมด" };
    const dd = document.createElement("div");
    dd.className = "rfs-dd" + (alignRight ? " align-r" : "");
    dd.innerHTML = `
      <button type="button" class="rfs-dd-btn" aria-haspopup="listbox" aria-expanded="false">
        <span class="rfs-dd-txt"><span class="rfs-dd-lbl">${esc(label)}</span><span class="rfs-dd-val">${esc(cur.label)}</span></span>
        ${CHEV_SVG}
      </button>
      <div class="rfs-dd-menu" role="listbox">
        ${searchable ? `<input type="search" class="rfs-dd-q" placeholder="ค้นหา${esc(label)}…" autocomplete="off">` : ""}
        <div class="rfs-dd-list"></div>
      </div>`;
    const btn = dd.querySelector(".rfs-dd-btn");
    const listEl = dd.querySelector(".rfs-dd-list");
    const qEl = dd.querySelector(".rfs-dd-q");

    function fill(q = "") {
      const term = q.trim().toLowerCase();
      const filtered = term ? options.filter(o => o.label.toLowerCase().includes(term)) : options;
      if (!filtered.length) { listEl.innerHTML = `<div class="rfs-dd-empty">ไม่พบรายการ</div>`; return; }
      listEl.innerHTML = filtered.map(o =>
        `<button type="button" class="rfs-dd-opt${o.value === value ? " on" : ""}" data-v="${esc(o.value)}">${esc(o.label)}</button>`
      ).join("");
      listEl.querySelectorAll(".rfs-dd-opt").forEach(b => b.addEventListener("click", ev => {
        ev.stopPropagation();
        dd.classList.remove("open");
        btn.setAttribute("aria-expanded", "false");
        onChange(b.dataset.v);
      }));
    }
    fill();
    btn.addEventListener("click", ev => {
      ev.stopPropagation();
      const wasOpen = dd.classList.contains("open");
      document.querySelectorAll(".rfs-dd.open").forEach(x => { x.classList.remove("open"); x.querySelector(".rfs-dd-btn")?.setAttribute("aria-expanded", "false"); });
      if (!wasOpen) {
        dd.classList.add("open");
        btn.setAttribute("aria-expanded", "true");
        if (qEl) { qEl.value = ""; fill(""); setTimeout(() => qEl.focus(), 20); }
      }
    });
    if (qEl) {
      qEl.addEventListener("click", ev => ev.stopPropagation());
      qEl.addEventListener("input", () => fill(qEl.value));
    }
    slot.replaceWith(dd);
  }
  const optsFromSelect = sel => sel ? [...sel.options].map(o => ({ value: o.value, label: o.textContent.trim() })) : [{ value: "", label: "ทั้งหมด" }];
  document.addEventListener("click", () => document.querySelectorAll(".rfs-dd.open").forEach(x => { x.classList.remove("open"); x.querySelector(".rfs-dd-btn")?.setAttribute("aria-expanded", "false"); }));

  const FS = { mode: null, tab: "watch", collapsed: false }; // mode: null | "station" | "dam" | "rain"
  const MAP_IDS = { station: "map", dam: "damMap", rain: "rainMap" };

  // Inject "เต็มจอ" buttons on all 3 map card headers
  const FS_ICON = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>';
  [
    ["#mapcard .tbl-ctrl", "station"],
    ["#dammapcard .tbl-ctrl", "dam"],
    ["#rainmapcard .tbl-ctrl", "rain"],
  ].forEach(([sel, mode]) => {
    const host = document.querySelector(sel);
    if (!host) return;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "rid-fs-open";
    btn.dataset.fsOpen = mode;
    btn.title = "เปิดโหมดแผนที่เต็มจอ (Floating Cards)";
    btn.innerHTML = `${FS_ICON}เต็มจอ`;
    btn.addEventListener("click", () => openFs(mode));
    host.appendChild(btn);
  });

  // Build floating shell once
  const topBar = document.createElement("header");
  topBar.className = "rfs-top";
  topBar.innerHTML = `
    <div class="rfs-brand"><svg viewBox="0 0 64 64" aria-hidden="true"><use href="#ic-logo"/></svg><span>RID<b>Water</b></span></div>
    <div class="rfs-tabs" role="tablist" aria-label="สลับแผนที่เต็มจอ">
      <button type="button" data-rfsmode="station"><span class="lbl-f">สถานีวัดน้ำ</span><span class="lbl-s">สถานี</span></button>
      <button type="button" data-rfsmode="dam"><span class="lbl-f">เขื่อนและอ่างเก็บน้ำ</span><span class="lbl-s">เขื่อน</span></button>
      <button type="button" data-rfsmode="rain"><span class="lbl-f">ฝนสะสม 24 ชม.</span><span class="lbl-s">ฝน 24 ชม.</span></button>
      <button type="button" data-rfsmode="3d"><span class="lbl-f">🏔️ แผนที่ 3 มิติ</span><span class="lbl-s">🏔️ 3D</span></button>
    </div>
    <div class="rfs-top-r">
      <button type="button" class="rfs-exit-top" id="rfsExitTop" title="กลับหน้าภาพรวม (Esc)" aria-label="กลับหน้าภาพรวม"><span class="lbl-f">⤡ กลับหน้าภาพรวม</span><span class="lbl-s">✕</span></button>
    </div>`;

  const layer = document.createElement("div");
  layer.className = "rfs-layer";
  layer.innerHTML = `
    <button type="button" class="rfs-mob-list-btn" id="rfsMobListBtn" aria-expanded="false">☰ รายการ</button>
    <aside class="rfs-left" id="rfsLeft">
      <button type="button" class="rfs-collapse" id="rfsCollapse" title="พับ/ขยายแผงซ้าย" aria-label="พับหรือขยายแผงซ้าย">«</button>
      <div class="rfs-left-inner" id="rfsLeftBody"></div>
    </aside>
    <div class="rfs-tr" id="rfsTr"></div>
    <div class="rfs-br">
      <div class="rfs-dark" id="rfsDark"></div>
      <div class="rfs-bar" id="rfsBar"></div>
    </div>`;

  const frame3d = document.createElement("iframe");
  frame3d.id = "rfs3dFrame";
  frame3d.className = "rfs-3d-frame";
  frame3d.title = "แผนที่ภูมิประเทศ 3 มิติ RIDWater";
  document.body.append(topBar, layer, frame3d);

  function activeMapObj() {
    if (FS.mode === "station") return window.RID_FS?.stationMap?.() || null;
    if (FS.mode === "dam") return window.RID_FS?.damMap?.() || null;
    if (FS.mode === "rain") return window.RID_RAIN_FS?.map?.() || null;
    return null;
  }

  const HOST_IDS = { station: "mapcard", dam: "dammapcard", rain: "rainmapcard" };

  function openFs(mode) {
    // Clear previous active map class & scrollWheelZoom
    const prevMap = activeMapObj();
    if (prevMap) prevMap.scrollWheelZoom.disable();
    Object.values(HOST_IDS).forEach(id => document.getElementById(id)?.classList.remove("rid-fs-host"));

    FS.mode = mode;
    FS.tab = "watch";
    if (window.innerWidth <= 780) {
      FS.collapsed = true;
      const lp = document.getElementById("rfsLeft");
      const mb = document.getElementById("rfsMobListBtn");
      lp?.classList.add("collapsed");
      if (mb) { mb.classList.remove("on"); mb.textContent = "☰ รายการ"; mb.setAttribute("aria-expanded", "false"); }
    }
    document.body.classList.add("rid-fs-on");
    document.body.classList.toggle("rid-fs-3d", mode === "3d");
    topBar.querySelectorAll("[data-rfsmode]").forEach(b => b.classList.toggle("on", b.dataset.rfsmode === mode));

    if (mode === "3d") {
      if (!frame3d.getAttribute("src")) frame3d.src = "dashboard/map3d.html?v=12";
      else { try { frame3d.contentWindow?.postMessage({ ridTheme: document.documentElement.dataset.theme || "dark" }, "*"); } catch (e) {} }
      return;
    }

    document.getElementById(HOST_IDS[mode])?.classList.add("rid-fs-host");
    const m = activeMapObj();
    if (m) {
      m.scrollWheelZoom.enable();
      m.off("zoomend", syncZoomLbl);
      m.on("zoomend", syncZoomLbl);
    }
    renderFs();
    setTimeout(() => {
      const mm = activeMapObj();
      if (mm) { mm.invalidateSize(); syncZoomLbl(); }
    }, 150);
  }

  function closeFs() {
    if (!FS.mode) return;
    const prevMap = activeMapObj();
    if (prevMap) prevMap.scrollWheelZoom.disable();
    Object.values(HOST_IDS).forEach(id => document.getElementById(id)?.classList.remove("rid-fs-host"));
    FS.mode = null;
    document.body.classList.remove("rid-fs-on", "rid-fs-3d");
    setTimeout(() => {
      window.RID_FS?.stationMap?.()?.invalidateSize();
      window.RID_FS?.damMap?.()?.invalidateSize();
      window.RID_RAIN_FS?.map?.()?.invalidateSize();
    }, 160);
  }

  function syncZoomLbl() {
    const z = document.getElementById("rfsZoomLbl");
    const m = activeMapObj();
    if (z && m) z.textContent = `Z${Math.round(m.getZoom())}`;
  }

  function renderToolbar() {
    const bar = document.getElementById("rfsBar");
    if (!bar) return;
    const m = activeMapObj();
    const zTxt = m ? `Z${Math.round(m.getZoom())}` : "Z6";
    let extras = "";
    if (FS.mode === "station" && window.RID_FS) {
      const f = window.RID_FS.layerFlags();
      extras = `<span class="rfs-sep"></span>
        <button type="button" data-rfsact="rivers" class="${f.rivers ? "on" : ""}">แม่น้ำ</button>
        <button type="button" data-rfsact="ind" class="${f.ind ? "on" : ""}">นิคมฯ</button>
        <button type="button" data-rfsact="flood" class="${f.flood ? "on" : ""}">น้ำท่วม 69</button>`;
    } else if (FS.mode === "dam" && window.RID_FS) {
      const f = window.RID_FS.layerFlags();
      extras = `<span class="rfs-sep"></span>
        <button type="button" data-rfsact="rivers" class="${f.rivers ? "on" : ""}">แม่น้ำ</button>
        <button type="button" data-rfsact="ind" class="${f.ind ? "on" : ""}">นิคมฯ</button>`;
    } else if (FS.mode === "rain" && window.RID_RAIN_FS) {
      const on = !!window.RID_RAIN_FS.state().indOn;
      extras = `<span class="rfs-sep"></span>
        <button type="button" data-rfsact="rainInd" class="${on ? "on" : ""}">นิคมฯ</button>`;
    }
    bar.innerHTML = `
      <button type="button" data-rfsact="exit">⤡ ภาพรวม</button>
      <span class="rfs-sep"></span>
      <button type="button" data-rfsact="zout" aria-label="ซูมออก">−</button>
      <span class="rfs-zval" id="rfsZoomLbl">${zTxt}</span>
      <button type="button" data-rfsact="zin" aria-label="ซูมเข้า">+</button>
      <span class="rfs-sep"></span>
      <button type="button" data-rfsact="th">โฟกัสไทย</button>
      ${extras}`;
  }

  function renderStationFs() {
    const api = window.RID_FS;
    const left = document.getElementById("rfsLeftBody"), tr = document.getElementById("rfsTr"), dk = document.getElementById("rfsDark");
    if (!api) { left.innerHTML = `<div class="msg">กำลังโหลดข้อมูลสถานี…</div>`; return; }
    const S = api.stations();
    const list = S.list || [];
    const s = S.sel || list[0] || null;
    const watchList = [...list].filter(x => x.pct != null && x.pct >= 70).sort((a, b) => b.pct - a.pct);
    const pool = (FS.tab === "watch" ? (watchList.length ? watchList : [...list].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1))) : [...list].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1))).slice(0, 15);
    const provSel = document.getElementById("fProv");
    const stSel = document.getElementById("fStatus");

    if (s) {
      const st = api.wStatus(s.pct);
      const col = stCol(st);
      const pctStr = s.pct == null ? "–" : `${api.fmt(s.pct, 1)}%`;
      left.innerHTML = `
        <div class="rfsl-head">
          <div class="rfsl-badge" style="background:${col}">${pctStr}</div>
          <div style="min-width:0">
            <div class="rfsl-title">${esc(s.code)} ${esc(s.name)}</div>
            <div class="rfsl-sub">${esc([s.river, s.prov && "จ." + s.prov].filter(Boolean).join(" · "))}</div>
          </div>
        </div>
        <div class="rfsl-specs">
          <div><span>ระดับน้ำ</span><b>${s.wl == null ? "–" : api.fmt(s.wl, 2) + " ม."}</b></div>
          <div><span>ห่างตลิ่ง</span><b>${s.diff == null ? "–" : api.fmt(s.diff, 2) + " ม."}</b></div>
          <div><span>แนวโน้ม</span><b>${esc(s.trend || "–")}</b></div>
        </div>
        <div class="rfsl-filters">
          <div id="rfsProvSlot"></div>
          <div id="rfsStatSlot"></div>
        </div>
        <button type="button" class="rfsl-cta" id="rfsFocusSt">โฟกัสสถานี ${esc(s.code)} บนแผนที่</button>
        <div class="rfsl-tabs">
          <button type="button" data-rfstab="watch" class="${FS.tab === "watch" ? "on" : ""}">เฝ้าระวัง (${watchList.length})</button>
          <button type="button" data-rfstab="all" class="${FS.tab === "all" ? "on" : ""}">ทั้งหมด (${list.length})</button>
        </div>
        <div class="rfsl-list">${pool.map((x, i) => {
          const xs = api.wStatus(x.pct);
          return `<button type="button" class="rfsl-item${x.code === s.code ? " sel" : ""}" data-stcode="${esc(x.code)}">
            <span class="rfsl-num">${i + 1}</span>
            <span class="rfsl-box">
              <span class="rfsl-top"><span class="rfsl-pill" style="background:${stCol(xs)}">${x.pct == null ? "–" : api.fmt(x.pct, 0) + "%"}</span><span style="color:var(--muted)">${esc(xs.label)}</span></span>
              <span class="rfsl-loc">${esc(x.code)} ${esc(x.name)}</span>
              <span class="rfsl-meta">${esc(x.prov ? "จ." + x.prov : "")} · ห่างตลิ่ง ${x.diff == null ? "–" : api.fmt(x.diff, 2) + " ม."}</span>
            </span>
          </button>`;
        }).join("")}</div>`;
      mountDropdown(left.querySelector("#rfsProvSlot"), {
        label: "จังหวัด", options: optsFromSelect(provSel), value: provSel ? provSel.value : "", searchable: true,
        onChange: v => { if (provSel) { provSel.value = v; provSel.dispatchEvent(new Event("change")); setTimeout(renderFs, 60); } }
      });
      mountDropdown(left.querySelector("#rfsStatSlot"), {
        label: "สถานะ", options: optsFromSelect(stSel), value: stSel ? stSel.value : "", alignRight: true,
        onChange: v => { if (stSel) { stSel.value = v; stSel.dispatchEvent(new Event("change")); setTimeout(renderFs, 60); } }
      });
      left.querySelector("#rfsFocusSt")?.addEventListener("click", () => api.selectStation(s, { fly: true }));
      left.querySelectorAll("[data-rfstab]").forEach(b => b.addEventListener("click", () => { FS.tab = b.dataset.rfstab; renderFs(); }));
      left.querySelectorAll("[data-stcode]").forEach(b => b.addEventListener("click", () => {
        const found = list.find(x => x.code === b.dataset.stcode);
        if (found) api.selectStation(found, { fly: true });
      }));

      // Top-Right Card: % Bank + Nearest IEAT Estate
      const est = api.estOf(s);
      const barPct = Math.max(4, Math.min(100, s.pct || 0));
      tr.innerHTML = `
        <div class="rfstr-head">
          <span class="rfstr-ico" style="background:${col}">💧</span>
          <div style="min-width:0"><div class="rfstr-nm">ระดับน้ำเทียบตลิ่ง</div><div class="rfstr-op">${esc(st.label)} · ${esc(s.basin || "ลุ่มน้ำไทย")}</div></div>
        </div>
        ${est ? `<div class="rfstr-pill"><span>นิคมฯ ${esc(est.est)}</span><span>ห่าง ${api.fmtKm(est.km)}</span></div>` : ""}
        <div>
          <div class="rfstr-lbl">ความจุลำน้ำเทียบระดับตลิ่ง (100% = เสมอตลิ่ง)</div>
          <div class="rfstr-track"><div class="rfstr-fill" style="width:${barPct}%;background:${col}"></div></div>
        </div>
        <div class="rfstr-foot"><b>${pctStr}</b><span>${s.q != null ? `ไหล ${api.fmt(s.q, 0)} ลบ.ม./วิ` : esc(s.trend || "")}</span></div>`;
    }

    // Bottom-Right Dark Summary Card
    const cnt = { flood: 0, high: 0, normal: 0, low: 0 };
    list.forEach(x => { const k = api.wStatus(x.pct).key; if (cnt[k] != null) cnt[k]++; });
    const tot = Math.max(1, cnt.flood + cnt.high + cnt.normal + cnt.low);
    const bCls = cnt.flood > 0 ? "crit" : cnt.high > 0 ? "warn" : "";
    const bTxt = cnt.flood > 0 ? `ล้นตลิ่ง ${cnt.flood} สถานี` : cnt.high > 0 ? `เฝ้าระวังน้ำมาก ${cnt.high} สถานี` : "สถานการณ์น้ำปกติ";
    dk.innerHTML = `
      <span class="rfsd-badge ${bCls}"><i></i>${bTxt}</span>
      <div class="rfsd-title">สถานีวัดน้ำทั้งหมด ${list.length.toLocaleString("th-TH")} แห่ง</div>
      <div class="rfsd-sub">ล้นตลิ่ง ${cnt.flood} · น้ำมาก ${cnt.high} · ปกติ ${cnt.normal} · น้ำน้อย ${cnt.low}</div>
      <div class="rfsd-bar">
        <i style="width:${cnt.flood/tot*100}%;background:var(--s-flood)"></i>
        <i style="width:${cnt.high/tot*100}%;background:var(--s-high)"></i>
        <i style="width:${cnt.normal/tot*100}%;background:var(--s-normal)"></i>
        <i style="width:${cnt.low/tot*100}%;background:var(--s-low)"></i>
      </div>`;
  }

  function renderDamFs() {
    const api = window.RID_FS;
    const left = document.getElementById("rfsLeftBody"), tr = document.getElementById("rfsTr"), dk = document.getElementById("rfsDark");
    if (!api) { left.innerHTML = `<div class="msg">กำลังโหลดข้อมูลเขื่อน…</div>`; return; }
    const D = api.dams();
    const list = D.list || [];
    const d = D.sel || list[0] || null;
    const watchList = [...list].filter(x => x.pct != null && x.pct >= 80).sort((a, b) => b.pct - a.pct);
    const pool = (FS.tab === "watch" ? (watchList.length ? watchList : [...list].sort((a, b) => (b.pct ?? -1) - (a.pct ?? -1))) : [...list].sort((a, b) => (b.cap ?? 0) - (a.cap ?? 0))).slice(0, 15);
    const regSel = document.getElementById("dRegion");

    if (d) {
      const st = api.dStatus(d.pct);
      const col = stCol(st);
      const pctStr = d.pct == null ? "–" : `${api.fmt(d.pct, 1)}%`;
      left.innerHTML = `
        <div class="rfsl-head">
          <div class="rfsl-badge" style="background:${col}">${pctStr}</div>
          <div style="min-width:0">
            <div class="rfsl-title">${esc(d.name)}</div>
            <div class="rfsl-sub">${esc(d.region)} · ${d.large ? "เขื่อนขนาดใหญ่" : "อ่างขนาดกลาง"}</div>
          </div>
        </div>
        <div class="rfsl-specs">
          <div><span>ปริมาตรน้ำ</span><b>${d.vol == null ? "–" : api.fmt(d.vol, 0) + " ล."}</b></div>
          <div><span>ไหลเข้า</span><b>${d.inflow == null ? "–" : api.fmt(d.inflow, 2)}</b></div>
          <div><span>ระบายออก</span><b>${d.outflow == null ? "–" : api.fmt(d.outflow, 2)}</b></div>
        </div>
        <div class="rfsl-filters">
          <div id="rfsDRegSlot"></div>
          <div id="rfsDSizeSlot"></div>
        </div>
        <button type="button" class="rfsl-cta" id="rfsFocusDam">โฟกัส ${esc(d.name)} บนแผนที่</button>
        <div class="rfsl-tabs">
          <button type="button" data-rfstab="watch" class="${FS.tab === "watch" ? "on" : ""}">น้ำมาก ≥80% (${watchList.length})</button>
          <button type="button" data-rfstab="all" class="${FS.tab === "all" ? "on" : ""}">เขื่อนหลัก (${list.length})</button>
        </div>
        <div class="rfsl-list">${pool.map((x, i) => {
          const xs = api.dStatus(x.pct);
          return `<button type="button" class="rfsl-item${x.id === d.id ? " sel" : ""}" data-damid="${esc(x.id)}">
            <span class="rfsl-num">${i + 1}</span>
            <span class="rfsl-box">
              <span class="rfsl-top"><span class="rfsl-pill" style="background:${stCol(xs)}">${x.pct == null ? "–" : api.fmt(x.pct, 0) + "%"}</span><span style="color:var(--muted)">${esc(xs.label)}</span></span>
              <span class="rfsl-loc">${esc(x.name)}</span>
              <span class="rfsl-meta">${esc(x.region)} · ปริมาตร ${x.vol == null ? "–" : api.fmt(x.vol, 0)} ล้าน ลบ.ม.</span>
            </span>
          </button>`;
        }).join("")}</div>`;
      mountDropdown(left.querySelector("#rfsDRegSlot"), {
        label: "ภูมิภาค", options: optsFromSelect(regSel), value: regSel ? regSel.value : "",
        onChange: v => { if (regSel) { regSel.value = v; regSel.dispatchEvent(new Event("change")); setTimeout(renderFs, 60); } }
      });
      mountDropdown(left.querySelector("#rfsDSizeSlot"), {
        label: "ขนาดเขื่อน", value: D.size || "", alignRight: true,
        options: [{ value: "", label: "ทั้งหมด" }, { value: "large", label: "ขนาดใหญ่" }, { value: "medium", label: "ขนาดกลาง" }],
        onChange: v => { document.querySelector(`#dams [data-size="${v}"]`)?.click(); setTimeout(renderFs, 60); }
      });
      left.querySelector("#rfsFocusDam")?.addEventListener("click", () => api.selectDam(d, { fly: true }));
      left.querySelectorAll("[data-rfstab]").forEach(b => b.addEventListener("click", () => { FS.tab = b.dataset.rfstab; renderFs(); }));
      left.querySelectorAll("[data-damid]").forEach(b => b.addEventListener("click", () => {
        const found = list.find(x => x.id === b.dataset.damid);
        if (found) api.selectDam(found, { fly: true });
      }));

      const usable = d.vol != null && d.dead != null ? Math.max(0, d.vol - d.dead) : null;
      const barPct = Math.max(4, Math.min(100, d.pct || 0));
      tr.innerHTML = `
        <div class="rfstr-head">
          <span class="rfstr-ico" style="background:${col}">🏞️</span>
          <div style="min-width:0"><div class="rfstr-nm">${esc(d.name)}</div><div class="rfstr-op">${esc(st.label)} · เก็บกักปกติ ${d.normal ? api.fmt(d.normal, 0) + " ล." : "–"}</div></div>
        </div>
        ${usable != null ? `<div class="rfstr-pill"><span>น้ำใช้การได้</span><span>${api.fmt(usable, 0)} ล้าน ลบ.ม.</span></div>` : ""}
        <div>
          <div class="rfstr-lbl">ปริมาณน้ำเทียบระดับเก็บกักปกติ (%)</div>
          <div class="rfstr-track"><div class="rfstr-fill" style="width:${barPct}%;background:${col}"></div></div>
        </div>
        <div class="rfstr-foot"><b>${pctStr}</b><span>${d.vol != null ? api.fmt(d.vol, 0) + " ล้าน ลบ.ม." : ""}</span></div>`;
    }

    const cnt = { flood: 0, high: 0, normal: 0, low: 0 };
    list.forEach(x => { const k = api.dStatus(x.pct).key; if (cnt[k] != null) cnt[k]++; });
    const tot = Math.max(1, cnt.flood + cnt.high + cnt.normal + cnt.low);
    const bCls = cnt.flood > 0 ? "crit" : cnt.high > 0 ? "warn" : "";
    dk.innerHTML = `
      <span class="rfsd-badge ${bCls}"><i></i>${cnt.flood ? `เกินเก็บกัก ${cnt.flood} แห่ง` : `น้ำมาก ${cnt.high} แห่ง`}</span>
      <div class="rfsd-title">เขื่อนและอ่างเก็บน้ำ ${list.length.toLocaleString("th-TH")} แห่ง</div>
      <div class="rfsd-sub">เกินเก็บกัก ${cnt.flood} · น้ำมาก ${cnt.high} · ปกติ ${cnt.normal} · น้ำน้อย ${cnt.low}</div>
      <div class="rfsd-bar">
        <i style="width:${cnt.flood/tot*100}%;background:var(--s-flood)"></i>
        <i style="width:${cnt.high/tot*100}%;background:var(--s-high)"></i>
        <i style="width:${cnt.normal/tot*100}%;background:var(--s-normal)"></i>
        <i style="width:${cnt.low/tot*100}%;background:var(--s-low)"></i>
      </div>`;
  }

  function renderRainFs() {
    const api = window.RID_RAIN_FS;
    const left = document.getElementById("rfsLeftBody"), tr = document.getElementById("rfsTr"), dk = document.getElementById("rfsDark");
    if (!api) { left.innerHTML = `<div class="msg">กำลังโหลดข้อมูลฝน…</div>`; return; }
    const R = api.state();
    const pts = (R.pts || []).filter(p => api.inScope(p)).sort((a, b) => b.r - a.r);
    const wet = pts.filter(p => p.r >= 0.1);
    const p = R.selPt && pts.includes(R.selPt) ? R.selPt : (pts[0] || null);
    const pool = (FS.tab === "watch" ? pts.filter(x => x.r >= 10) : pts).slice(0, 15);
    const basinSel = document.getElementById("rBasin");

    if (p) {
      const lv = api.lvOf(p.r), col = api.col(lv);
      left.innerHTML = `
        <div class="rfsl-head">
          <div class="rfsl-badge" style="background:${col}">${api.fmt(p.r)} มม.</div>
          <div style="min-width:0">
            <div class="rfsl-title">${esc(p.n || "สถานีวัดฝน")}</div>
            <div class="rfsl-sub">${esc([p.a && "อ." + p.a, p.p && "จ." + p.p].filter(Boolean).join(" "))}</div>
          </div>
        </div>
        <div class="rfsl-specs">
          <div><span>ระดับฝน</span><b>${esc(lv.label)}</b></div>
          <div><span>ฝน 1 ชม.</span><b>${p.h == null ? "–" : api.fmt(p.h) + " มม."}</b></div>
          <div><span>ลุ่มน้ำ</span><b>${esc(api.basinName(p.b))}</b></div>
        </div>
        <div class="rfsl-filters" style="grid-template-columns:1fr">
          <div id="rfsRBasinSlot"></div>
        </div>
        <button type="button" class="rfsl-cta" id="rfsFocusRain">โฟกัสสถานีวัดฝนนี้บนแผนที่</button>
        <div class="rfsl-tabs">
          <button type="button" data-rfstab="watch" class="${FS.tab === "watch" ? "on" : ""}">ปานกลาง–หนัก (${pts.filter(x => x.r >= 10).length})</button>
          <button type="button" data-rfstab="all" class="${FS.tab === "all" ? "on" : ""}">สูงสุด 15 สถานี</button>
        </div>
        <div class="rfsl-list">${(pool.length ? pool : pts.slice(0, 15)).map((x, i) => {
          const xl = api.lvOf(x.r), xc = api.col(xl);
          return `<button type="button" class="rfsl-item${x === p ? " sel" : ""}" data-ridx="${i}">
            <span class="rfsl-num">${i + 1}</span>
            <span class="rfsl-box">
              <span class="rfsl-top"><span class="rfsl-pill" style="background:${xc}">${api.fmt(x.r)} มม.</span><span style="color:var(--muted)">${esc(xl.label)}</span></span>
              <span class="rfsl-loc">${esc(x.n || "สถานีวัดฝน")}</span>
              <span class="rfsl-meta">${esc(x.p ? "จ." + x.p : "")} · ${esc(api.basinName(x.b))}</span>
            </span>
          </button>`;
        }).join("")}</div>`;
      mountDropdown(left.querySelector("#rfsRBasinSlot"), {
        label: "ลุ่มน้ำ", options: optsFromSelect(basinSel), value: basinSel ? basinSel.value : "", searchable: true,
        onChange: v => { if (basinSel) { basinSel.value = v; basinSel.dispatchEvent(new Event("change")); setTimeout(renderFs, 60); } }
      });
      left.querySelector("#rfsFocusRain")?.addEventListener("click", () => api.selectPt(p));
      left.querySelectorAll("[data-rfstab]").forEach(b => b.addEventListener("click", () => { FS.tab = b.dataset.rfstab; renderFs(); }));
      const shownArr = pool.length ? pool : pts.slice(0, 15);
      left.querySelectorAll("[data-ridx]").forEach(b => b.addEventListener("click", () => api.selectPt(shownArr[+b.dataset.ridx])));

      const barPct = Math.max(4, Math.min(100, Math.round((p.r / 90) * 100)));
      tr.innerHTML = `
        <div class="rfstr-head">
          <span class="rfstr-ico" style="background:${col}">🌧️</span>
          <div style="min-width:0"><div class="rfstr-nm">ฝนสะสม 24 ชม.</div><div class="rfstr-op">${esc(lv.label)} · ${esc(p.ag || "ThaiWater")}</div></div>
        </div>
        <div class="rfstr-pill"><span>เกณฑ์ฝนหนักมาก</span><span>&gt; 90 มม./24 ชม.</span></div>
        <div>
          <div class="rfstr-lbl">ปริมาณฝนสะสมเทียบเกณฑ์ฝนหนักมาก (90 มม.)</div>
          <div class="rfstr-track"><div class="rfstr-fill" style="width:${barPct}%;background:${col}"></div></div>
        </div>
        <div class="rfstr-foot"><b>${api.fmt(p.r)} มม.</b><span>${p.p ? "จ." + esc(p.p) : ""}</span></div>`;
    }

    const heavy = pts.filter(x => x.r > 35).length;
    const mod = pts.filter(x => x.r > 10 && x.r <= 35).length;
    const bCls = heavy > 0 ? "crit" : mod > 0 ? "warn" : "";
    dk.innerHTML = `
      <span class="rfsd-badge ${bCls}"><i></i>${heavy ? `ฝนหนัก–หนักมาก ${heavy} สถานี` : `มีฝนตก ${wet.length} สถานี`}</span>
      <div class="rfsd-title">สถานีวัดฝน ${pts.length.toLocaleString("th-TH")} แห่ง</div>
      <div class="rfsd-sub">หนักมาก/หนัก ${heavy} · ปานกลาง ${mod} · มีฝนรวม ${wet.length} สถานี</div>
      <div class="rfsd-bar">
        <i style="width:${heavy/Math.max(1,pts.length)*100}%;background:#ef4444"></i>
        <i style="width:${mod/Math.max(1,pts.length)*100}%;background:#f59e0b"></i>
        <i style="width:${Math.max(0,wet.length-heavy-mod)/Math.max(1,pts.length)*100}%;background:#38bdf8"></i>
      </div>`;
  }

  function renderFs() {
    if (!FS.mode) return;
    if (FS.mode === "station") renderStationFs();
    else if (FS.mode === "dam") renderDamFs();
    else if (FS.mode === "rain") renderRainFs();
    renderToolbar();
  }

  // Wire global events
  topBar.addEventListener("click", ev => {
    const b = ev.target.closest("[data-rfsmode]");
    if (b) openFs(b.dataset.rfsmode);
  });
  function setDrawerCollapsed(flag) {
    FS.collapsed = flag;
    document.getElementById("rfsLeft").classList.toggle("collapsed", FS.collapsed);
    const colBtn = document.getElementById("rfsCollapse");
    if (colBtn) colBtn.textContent = FS.collapsed ? "»" : "«";
    const mobBtn = document.getElementById("rfsMobListBtn");
    if (mobBtn) {
      mobBtn.classList.toggle("on", !FS.collapsed);
      mobBtn.textContent = FS.collapsed ? "☰ รายการ" : "✕ ปิดรายการ";
      mobBtn.setAttribute("aria-expanded", String(!FS.collapsed));
    }
  }
  document.getElementById("rfsExitTop").addEventListener("click", closeFs);
  document.getElementById("rfsCollapse").addEventListener("click", () => setDrawerCollapsed(!FS.collapsed));
  document.getElementById("rfsMobListBtn").addEventListener("click", () => setDrawerCollapsed(!FS.collapsed));
  document.getElementById("rfsLeftBody").addEventListener("click", ev => {
    if (window.innerWidth <= 780 && ev.target.closest(".rfsl-cta, .rfsl-item")) {
      setTimeout(() => setDrawerCollapsed(true), 120);
    }
  });
  document.getElementById("rfsBar").addEventListener("click", ev => {
    const b = ev.target.closest("[data-rfsact]");
    if (!b) return;
    const a = b.dataset.rfsact, m = activeMapObj();
    if (a === "exit") closeFs();
    else if (a === "zin" && m) m.zoomIn();
    else if (a === "zout" && m) m.zoomOut();
    else if (a === "th") {
      if (FS.mode === "rain") window.RID_RAIN_FS?.focusTH?.();
      else window.RID_FS?.focusTH?.(m);
    } else if (a === "rivers") { window.RID_FS?.toggleRivers?.(); renderToolbar(); }
    else if (a === "ind") { window.RID_FS?.toggleInd?.(); renderToolbar(); }
    else if (a === "flood") { window.RID_FS?.toggleFlood?.(); renderToolbar(); }
    else if (a === "rainInd") { window.RID_RAIN_FS?.toggleInd?.(); renderToolbar(); }
  });
  document.addEventListener("keydown", ev => {
    if (ev.key === "Escape" && FS.mode) closeFs();
  });
  window.addEventListener("rid-fs-update", () => { if (FS.mode) renderFs(); renderAllZoomLabels(); });

  /* ===== Smart Zoom-In Mini Labels (Stations / Dams / Rain) ===== */
  const lblLayers = { station: null, dam: null, rain: null };
  const lblBound = new WeakSet();

  function shortTxt(s, max = 18) {
    const str = String(s || "").trim();
    return str.length > max ? str.slice(0, max - 1) + "…" : str;
  }

  function renderZoomLabelsFor(kind, m, items, minZoom, buildFn) {
    if (!m || typeof L === "undefined") return;
    if (!lblBound.has(m)) {
      lblBound.add(m);
      m.on("zoomend moveend", () => renderAllZoomLabels());
    }
    if (!lblLayers[kind]) lblLayers[kind] = L.layerGroup().addTo(m);
    const layer = lblLayers[kind];
    layer.clearLayers();
    if (m.getZoom() < minZoom || !items || !items.length) return;

    const bounds = m.getBounds().pad(0.05);
    const placed = [];
    const maxLabels = m.getZoom() >= minZoom + 2 ? 40 : 22;

    for (const item of items) {
      if (placed.length >= maxLabels) break;
      if (item.lat == null || item.lon == null) continue;
      if (!bounds.contains([item.lat, item.lon])) continue;
      const pt = m.latLngToContainerPoint([item.lat, item.lon]);
      // Simple screen-space collision check so labels never overlap
      if (placed.some(p => Math.abs(p.x - pt.x) < 168 && Math.abs(p.y - pt.y) < 28)) continue;
      placed.push(pt);
      const info = buildFn(item);
      if (!info) continue;
      const icon = L.divIcon({
        className: "rfs-lbl-wrap",
        iconSize: [0, 0],
        html: `<div class="rfs-pin-lbl${info.sel ? " sel" : ""}"><i style="background:${info.col}"></i><b>${esc(info.name)}</b><span class="v" style="color:${info.col}">${esc(info.val)}</span>${info.sub ? `<span class="u">${esc(info.sub)}</span>` : ""}</div>`
      });
      const mk = L.marker([item.lat, item.lon], { icon, interactive: true, keyboard: false, zIndexOffset: info.sel ? 900 : 400 });
      if (info.onClick) mk.on("click", info.onClick);
      mk.addTo(layer);
    }
  }

  function renderAllZoomLabels() {
    const api = window.RID_FS;
    if (api) {
      const S = api.stations();
      const sMap = api.stationMap();
      if (sMap && S && S.list) {
        const sSorted = [...S.list].sort((a, b) => {
          if (S.sel && a.code === S.sel.code) return -1;
          if (S.sel && b.code === S.sel.code) return 1;
          return (b.pct ?? -1) - (a.pct ?? -1);
        });
        renderZoomLabelsFor("station", sMap, sSorted, 10, s => {
          const st = api.wStatus(s.pct);
          return {
            sel: S.sel && s.code === S.sel.code,
            col: stCol(st),
            name: shortTxt(s.name || s.code, 18),
            val: s.pct == null ? "–" : `${api.fmt(s.pct, 0)}%`,
            sub: s.wl == null ? "" : `· ${api.fmt(s.wl, 2)} ม.`,
            onClick: () => api.selectStation(s, { fly: false }),
          };
        });
      }

      const D = api.dams();
      const dMap = api.damMap();
      if (dMap && D && D.list) {
        const dSorted = [...D.list].sort((a, b) => {
          if (D.sel && a.id === D.sel.id) return -1;
          if (D.sel && b.id === D.sel.id) return 1;
          return (b.pct ?? -1) - (a.pct ?? -1);
        });
        renderZoomLabelsFor("dam", dMap, dSorted, 8.5, d => {
          const st = api.dStatus(d.pct);
          return {
            sel: D.sel && d.id === D.sel.id,
            col: stCol(st),
            name: shortTxt(d.name, 18),
            val: d.pct == null ? "–" : `${api.fmt(d.pct, 0)}%`,
            sub: d.vol == null ? "" : `· ${api.fmt(d.vol, 0)} ล.`,
            onClick: () => api.selectDam(d, { fly: false }),
          };
        });
      }
    }

    const rapi = window.RID_RAIN_FS;
    if (rapi) {
      const R = rapi.state();
      const rMap = rapi.map();
      if (rMap && R && R.pts) {
        const rSorted = R.pts.filter(p => rapi.inScope(p)).sort((a, b) => {
          if (R.selPt && a === R.selPt) return -1;
          if (R.selPt && b === R.selPt) return 1;
          return (b.r ?? -1) - (a.r ?? -1);
        });
        renderZoomLabelsFor("rain", rMap, rSorted, 10, p => {
          const lv = rapi.lvOf(p.r);
          return {
            sel: R.selPt && p === R.selPt,
            col: rapi.col(lv),
            name: shortTxt(p.n || "สถานีฝน", 16),
            val: `${rapi.fmt(p.r)} มม.`,
            sub: "",
            onClick: () => rapi.selectPt(p),
          };
        });
      }
    }
  }

  // Initial hook once maps finish mounting
  setTimeout(renderAllZoomLabels, 1200);
  setTimeout(renderAllZoomLabels, 2800);
})();
