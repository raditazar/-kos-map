"use strict";
/* Kos Map v3 – property-app style UI. Vanilla JS + Leaflet. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = (n) => (n == null ? "–" : "Rp" + Math.round(n).toLocaleString("id-ID"));
const jt = n => (n / 1e6).toLocaleString("id-ID", {maximumFractionDigits:2}) + " jt";
const GENDER = { putra: "Putra", campur: "Campur", unknown: "Tipe belum jelas", putri: "Putri" };
const SRC = { mamikos: "Mamikos", gmaps: "Google Maps", rukita: "Rukita" };
const STATUS = [["", "Tidak di shortlist"], ["baru", "Disimpan"], ["dihubungi", "Sudah dihubungi"], ["survei", "Jadwal survei"], ["pilih", "Kandidat kuat"], ["tolak", "Ditolak"]];
const PART_LABEL = { harga: "Harga", telepon: "Nomor telepon", foto: "Foto", ulasan: "Rating & ulasan", gender: "Tipe jelas",
  fasilitas: "Fasilitas ≥ 3", multi_sumber: "Ada di >1 sumber", lokasi: "Lokasi (60% AXA : 40% CEO)", fasilitas_wajib: "Fasilitas wajib", kelengkapan: "Kelengkapan data" };

// Simple line icons (24x24, stroke=currentColor)
const P = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  km_dalam: P('<path d="M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M6 12V5a2 2 0 0 1 4 0"/>'),
  ac: P('<path d="M12 2v30M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1 19.1 4.9"/>'),
  wifi: P('<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1"/>'),
  dapur: P('<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="M8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>'),
  laundry: P('<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6h.01M11 6h.01"/>'),
  kulkas: P('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M6 10h12M9 6v1M9 13v3"/>'),
  water_heater: P('<path d="M12 3s5 5.5 5 10a5 5 0 0 1-10 0c0-4.5 5-10 5-10z"/>'),
  listrik: P('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  parkir_motor: P('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l-3-7h4"/>'),
  kasur: P('<path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/>'),
  lemari: P('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M12 3v18M10 12h.01M14 12h.01"/>'),
  cctv: P('<path d="M3 7l13 4-2 4-11-3zM16 11l3 1-1 4M6 13v6H3"/>'),
  akses_24: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
};
const paths = {
  logo: "M3 20V8l9-5 9 5v12h-6v-7H9v7H3ZM12 7v2",
  search: "M16 16l5 5M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 1 1 15 0",
  pin: "M12 21S5 14 5 9a7 7 0 0 1 14 0c0 5-7 12-7 12ZM15 9a3 3 0 1 1-6 0 3 3 0 1 1 6 0",
  history: "M3 5v5h5M3 10a9 9 0 1 1 2 8M12 7v6l4 2",
  bookmark: "M6 21V4h12v17l-6-4Z",
  heart: "M12 21 4 13C-2 6 7 0 12 7c5-7 14-1 8 6Z",
  download: "M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4",
  settings: "M3 7h4m4 0h10M3 17h10m4 0h4M7 5v4h4V5ZM13 15v4h4v-4Z",
  panel: "M3 4h18v16H3ZM10 4v16M17 9l-3 3 3 3",
  fit: "M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6",
  plus: "M4 12h16M12 4v16", minus: "M4 12h16",
  close: "M5 5l14 14M5 19 19 5", left: "M15 5l-7 7 7 7", right: "M9 5l7 7-7 7",
};
for (const [name, path] of Object.entries(paths)) ICON[name] = P(`<path d="${path}"/>`);
$$("[data-icon]").forEach(el => {
  if (!el.textContent && el.tagName === "BUTTON") el.setAttribute("aria-label", el.title || (el.id === "lbPrev" ? "Foto sebelumnya" : "Foto berikutnya"));
  el.insertAdjacentHTML("afterbegin", ICON[el.dataset.icon]);
});
const FAC_ORDER = ["km_dalam", "ac", "wifi", "dapur", "laundry", "listrik", "water_heater", "kulkas", "parkir_motor", "cctv", "akses_24", "kasur", "lemari"];

const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const state = {
  cfg: null, center: null, scans: [], selectedScans: new Set(LS.get("scans", [])), items: [], byId: new Map(), shown: [],
  markers: new Map(), cards: new Map(), photoIdx: new Map(), compare: LS.get("compare", []), showMinimal: false,
  scanning: null, detail: null,
};

/* ============ map ============ */
const map = L.map("map", { zoomControl: false }).setView([-6.245, 106.812], 13);
map.attributionControl.setPrefix(false);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
}).addTo(map);
const cluster = L.markerClusterGroup({ animate: false, maxClusterRadius: 48, disableClusteringAtZoom: 16, showCoverageOnHover: false,
  iconCreateFunction: (c) => L.divIcon({ html: `<div>${c.getChildCount()}</div>`, className: "marker-cluster", iconSize: [40, 40] }) });
map.addLayer(cluster);
let circle = null, centerMarker = null;

const matchColor = s => s >= 65 ? "#78d6b0" : "#f1f3f5";

function updateScanButton() {
  $("#scanBtn").disabled = !state.center || !!(state.picking || state.scanning || state.editingLocation || $("#scanBtn").dataset.busy);
}

function setCenter(lat, lng, radius, name = "") {
  if (state.picking) exitPick();
  state.center = { lat, lng };
  state.editingLocation = false;
  if (radius) $("#radius").value = radius;
  const r = +$("#radius").value;
  $("#radiusVal").value = r;
  if (!circle) {
    circle = L.circle([lat, lng], { radius: r, color: "#78d6b0", weight: 2, dashArray: "6 6", fillOpacity: 0.05, interactive: false }).addTo(map);
    centerMarker = L.marker([lat, lng], { draggable: true, zIndexOffset: 2500, title: "Titik pusat scan (bisa digeser)",
      icon: L.divIcon({ className: "", html: `<div class="pick-pin"></div>`, iconSize: null }) }).addTo(map);
    centerMarker.on("drag", (e) => { const p = e.target.getLatLng(); circle.setLatLng(p); state.center = { lat: p.lat, lng: p.lng }; });
    centerMarker.on("dragend", () => setCenter(state.center.lat, state.center.lng));
  } else { circle.setLatLng([lat, lng]).setRadius(r); centerMarker.setLatLng([lat, lng]); }
  updateScanButton();
  $("#preset").value = name || `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
  $("#here").hidden = true;
  LS.set("location", {lat, lng, radius_m:r, name:$("#preset").value});
}

// Explicit picking also accepts clicks on top of existing markers.
let ghost = null;
function enterPick() {
  $("#here").hidden = true;
  closePops();
  state.picking = true;
  updateScanButton();
  $("#mapWrap").classList.add("picking");
  $("#pickHint").hidden = false;
  map.doubleClickZoom.disable();
}
function exitPick() {
  state.picking = false;
  updateScanButton();
  $("#mapWrap").classList.remove("picking");
  $("#pickHint").hidden = true;
  map.doubleClickZoom.enable();
  if (ghost) { map.removeLayer(ghost); ghost = null; }
}
$("#pickBtn").addEventListener("click", (e) => { e.stopPropagation(); enterPick(); });
$("#pickCancel").addEventListener("click", (e) => { e.stopPropagation(); exitPick(); });
map.on("mousemove", (e) => {
  if (!state.picking) return;
  if (!ghost) ghost = L.circle(e.latlng, { radius: +$("#radius").value, color: "#78d6b0", weight: 1.5, dashArray: "4 6", fillOpacity: 0.04, interactive: false }).addTo(map);
  else ghost.setLatLng(e.latlng);
});
map.on("mouseout", () => { if (ghost) { map.removeLayer(ghost); ghost = null; } });
map.on("click", (e) => {
  if (!state.picking && (state.scanning || $("#scanBtn").dataset.busy || $(".pop.open") || e.originalEvent?.detail > 1)) return;
  setCenter(e.latlng.lat, e.latlng.lng);
  toast("Titik scan ditetapkan · tekan “Scan area”");
});

/* ============ popovers ============ */
function closePops(except) { $$(".pop.open").forEach((p) => p !== except && p.classList.remove("open")); }
$$("[data-pop]").forEach((b) => b.addEventListener("click", (e) => {
  e.stopPropagation();
  const p = document.getElementById(b.dataset.pop);
  closePops(p);
  p.classList.toggle("open");
  placePop(p, b);
}));
$$(".pop").forEach((p) => p.addEventListener("click", (e) => e.stopPropagation()));
document.addEventListener("click", () => closePops());

/* ============ config & scans ============ */
async function loadConfig() {
  state.cfg = await (await fetch("/api/config")).json();

  for (const o of state.cfg.offices) {
    L.marker([o.lat, o.lng], { icon: L.divIcon({ className: "", html: `<div class="office">${esc(o.name)}</div>`, iconSize: null }), zIndexOffset: 2000 })
      .bindTooltip(esc(o.address)).addTo(map);
  }
  const b = state.cfg.balanced_point;
  L.marker([b.lat, b.lng], { icon: L.divIcon({ className: "", html: `<div class="balanced">${esc(b.name)}</div>`, iconSize: null }), zIndexOffset: 1900 })
    .bindTooltip(`Titik seimbang 60:40<br>AXA ${b.axa} mnt · CEO ${b.ceo} mnt`).addTo(map);
  const transit = L.geoJSON(state.cfg.transit, {
    style: (f) => ({ color: f.properties.color, weight: 4, opacity: 0.55 }),
    pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 4, color: f.properties.color, fillColor: "#fff", fillOpacity: 1, weight: 2 }).bindTooltip(esc(f.properties.name)),
  }).addTo(map);
  $("#transit").onchange = e => e.target.checked ? transit.addTo(map) : map.removeLayer(transit);

  const req = new Set(LS.get("required", state.cfg.scoring.default_required));
  for (const key of FAC_ORDER.slice(0, 8)) {
    const lab = esc(state.cfg.facilities[key]);
    $("#facMust").insertAdjacentHTML("beforeend", `<label><input type="checkbox" value="${key}"> ${lab}</label>`);
    $("#facReq").insertAdjacentHTML("beforeend", `<label><input type="checkbox" value="${key}" ${req.has(key) ? "checked" : ""}> ${lab}</label>`);
  }
  bindFilters();
  refreshShortlistCount();
  await loadScans();
  const last = state.scans.find(s => state.selectedScans.has(s.id));
  const loc = LS.get("location", last);
  if (loc) setCenter(loc.lat, loc.lng, loc.radius_m, loc.name);
  const view = LS.get("view");
  if (view) map.setView(view.center, view.zoom);
  else if (circle) fitArea();
  map.on("moveend", () => {
    if (state.detail) hlMarker(state.detail,true);
    LS.set("view", {center:map.getCenter(), zoom:map.getZoom()});
    if ($("#viewport").checked) render();
  });
  const active = state.scans.find(s => ["queued","running"].includes(s.status));
  if (active) {
    if (!state.selectedScans.has(active.id)) {
      state.selectedScans = new Set([active.id]);
      LS.set("scans", [active.id]);
    }
    if (!state.center || map.distance(state.center,active) > 1 || circle.getRadius() !== active.radius_m) {
      setCenter(active.lat,active.lng,active.radius_m,scanName(active));
      fitArea();
    }
    watch(active.id);
  }
  else await loadItems(!view);
}

function placePop(p, button) {
  const r = button.getBoundingClientRect();
  p.style.left = Math.max(8, Math.min(innerWidth - p.offsetWidth - 8, r.left)) + "px";
  p.style.top = r.bottom + 6 + "px";
  p.style.maxHeight = innerHeight - r.bottom - 18 + "px";
}

const clock = n => [Math.floor(n/60), Math.floor(n%60)].map(x => String(x).padStart(2,"0")).join(":");
const pins = LS.get("pins", []);
const scanName = s => {
  const near = state.cfg.presets.find(p => map.distance(p, s) < 100);
  return `#${s.id} · ${near?.name || s.lat.toFixed(4) + ", " + s.lng.toFixed(4)}`;
};

function choose(p) {
  setCenter(p.lat, p.lng, p.radius_m, p.name);
  if (p.filters) applyFilters(p.filters);
  closePops();
  fitArea();
}

function suggest(query) {
  const options = [...pins, ...state.cfg.presets, ...state.scans.map(s => ({...s,name:scanName(s)}))]
    .filter(p => p.name.toLowerCase().includes(query.toLowerCase()));
  const box = $("#suggest");
  closePops(box);
  box.innerHTML = options.map(p => `<button>${esc(p.name)} <small>${p.radius_m} m</small></button>`).join("") || "Lokasi belum tersimpan. Tandai titik di peta.";
  $$("button", box).forEach((b,i) => b.onclick = () => choose(options[i]));
  box.classList.add("open");
  placePop(box, $("#preset"));
}
$("#preset").onclick = e => { e.stopPropagation(); if (!$("#suggest").classList.contains("open")) suggest(""); };
$("#preset").onfocus = e => { e.target.select(); suggest(""); };
$("#preset").oninput = e => {
  state.editingLocation = true;
  updateScanButton();
  suggest(e.target.value);
};
$("#preset").onkeydown = e => {
  if (e.key === "Enter") { $("#suggest.open button")?.click(); e.target.blur(); }
  if (e.key === "ArrowDown") { e.preventDefault(); $("#suggest button")?.focus(); }
};
function revertLocation() {
  $("#preset").value = LS.get("location", {}).name || "";
  state.editingLocation = false;
  updateScanButton();
}
$("#preset").onblur = e => {
  if (!e.relatedTarget?.closest("#suggest")) revertLocation();
};

function renderPins() {
  $("#pins").innerHTML = pins.map(p => `<div><button>${esc(p.name)} · ${p.radius_m} m</button><button title="Hapus pencarian">${ICON.close}</button></div>`).join("") || "Belum ada pencarian tersimpan";
  $$("#pins div").forEach((row,i) => {
    row.firstChild.onclick = () => choose(pins[i]);
    row.lastChild.onclick = () => { pins.splice(i,1); LS.set("pins", pins); renderPins(); };
  });
}
$("#pinSearch").onclick = () => {
  if (!state.center) return toast("Pilih lokasi dahulu");
  const name = prompt("Nama pencarian", $("#preset").value)?.trim();
  if (!name) return;
  pins.unshift({...LS.get("location"),name,filters:filterValues()});
  LS.set("pins", pins);
  renderPins();
  toast("Pencarian tersimpan di Riwayat");
};

const failed = v => ["gagal","diblokir"].includes(v.status);
function retryButton(id, key) {
  return `<button class="link" data-retry="${id}" data-source="${key}">Ulangi ${SRC[key]}</button>`;
}

async function loadScans() {
  state.scans = await (await fetch("/api/scans")).json();
  renderPins();
  for (const id of state.selectedScans) if (!state.scans.some(s => s.id === id)) state.selectedScans.delete(id);
  if (!state.selectedScans.size && LS.get("scans") == null) {
    const last = state.scans.find(s => s.count);
    if (last) state.selectedScans.add(last.id);
  }
  $("#scanList").innerHTML = state.scans.map(s => `<div class="history-row">
    <label><input type="checkbox" value="${s.id}" ${state.selectedScans.has(s.id) ? "checked" : ""}>
    <span><b>${esc(scanName(s))}</b><br>${new Date(s.created_at*1000).toLocaleString("id-ID",{dateStyle:"medium",timeStyle:"short"})} · ${s.radius_m} m · ${s.count} listing
    · ${s.duration == null ? s.status : clock(s.duration)}<br>
    ${Object.entries(s.sources).map(([k,v]) => SRC[k]+" "+esc(v.status)).join(" · ")}</span></label>
    ${Object.entries(s.sources).filter(([,v]) => failed(v)).map(([k]) => retryButton(s.id,k)).join("")}</div>`).join("") || "Belum ada scan";
  $$("#scanList input").forEach(cb => cb.onchange = () => {
    cb.checked ? state.selectedScans.add(+cb.value) : state.selectedScans.delete(+cb.value);
    LS.set("scans", [...state.selectedScans]);
    $("#chipShort").classList.remove("on");
    if (cb.checked) {
      const s = state.scans.find(s => s.id === +cb.value);
      setCenter(s.lat,s.lng,s.radius_m,scanName(s));
    }
    closeDetail();
    loadItems(true);
  });
}

function fitArea() {
  map.fitBounds(circle.getBounds(), {padding:[32,32]});
}
$("#radius").oninput = e => {
  $("#radiusVal").value = e.target.value;
  if (circle) {
    circle.setRadius(+e.target.value);
    LS.set("location",{...LS.get("location"),radius_m:+e.target.value});
  }
};
$("#radiusVal").onchange = e => {
  $("#radius").value = e.target.value;
  $("#radius").dispatchEvent(new Event("input"));
};
map.on("dragend", () => $("#here").hidden = state.picking);
$("#here").onclick = () => {
  const c = map.getCenter();
  setCenter(c.lat,c.lng);
  toast("Pusat dipilih. Tekan Scan area untuk mencari.");
};

async function post(path, body) {
  const res = await fetch(path, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
  if (!res.ok) throw Error((await res.json()).detail || "Permintaan gagal");
  return res.json();
}
async function startScan(retry) {
  if (state.scanning || $("#scanBtn").dataset.busy) return toast("Tunggu scan aktif selesai");
  const sources = $$("#srcChecks input:checked").map(i => i.value);
  if (!retry && !sources.length) return toast("Pilih minimal satu sumber");
  if (!retry && (!state.center || state.picking || state.editingLocation)) return toast("Tentukan lokasi dahulu");
  if (!retry && (price("fMin") > price("fMax") || price("fMax") > 1e12)) return toast("Periksa rentang harga");
  const center = retry ? null : circle.getLatLng();
  $("#scanBtn").dataset.busy = "1";
  updateScanButton();
  try {
    const {scan_id} = await post(retry ? `/api/scan/${retry.retry}/retry?source=${retry.source}` : "/api/scan",
      retry ? undefined : {lat:center.lat, lng:center.lng, radius_m:circle.getRadius(), price_min:price("fMin"), price_max:price("fMax"),
       force_refresh:$("#force").checked, sources});
    closePops();
    closeDetail();
    $("#force").checked = false;
    ++loadSeq;
    if (retry) {
      const original = state.scans.find(s => s.id === +retry.retry);
      if (original) {
        state.selectedScans = new Set(state.scans.filter(s => state.selectedScans.has(s.id)
          && s.lat === original.lat && s.lng === original.lng && s.radius_m === original.radius_m).map(s => s.id));
        setCenter(original.lat, original.lng, original.radius_m, scanName(original));
        fitArea();
      }
      state.selectedScans.add(+retry.retry);
    } else {
      state.selectedScans.clear();
      if (!map.getBounds().contains(circle.getBounds())) fitArea();
      state.items = [];
      state.byId.clear();
      render();
    }
    state.selectedScans.add(scan_id);
    LS.set("scans", [...state.selectedScans]);
    $("#chipShort").classList.remove("on");
    setCollapsed(false);
    watch(scan_id);
    loadScans();
  } catch (e) { toast(e.message); }
  finally { delete $("#scanBtn").dataset.busy; updateScanButton(); }
}
$("#scanBtn").onclick = () => startScan();
for (const panel of [$("#scanList"),$("#bannerSrc")]) panel.onclick = e => {
  const b = e.target.closest("[data-retry]");
  if (b) startScan(b.dataset);
};
$("#dismiss").onclick = () => $("#scanBanner").hidden = true;
$("#cancel").onclick = async () => {
  try {
    await post(`/api/scan/${state.scanning}/cancel`);
    $("#cancel").disabled = true;
    $("#cancel").textContent = "Menghentikan…";
  } catch(e) { toast(e.message); }
};
function watch(id) {
  state.scanning = id;
  updateScanButton();
  $("#cancel").disabled = false;
  $("#cancel").hidden = false;
  $("#dismiss").hidden = true;
  $("#bannerTitle").textContent = "Menyiapkan scan…";
  $("#cancel").textContent = "Batalkan scan";
  $("#scanBanner").hidden = false;
  $("#bannerSrc").textContent = "";
  pollScan(id,-1);
}
async function pollScan(id, version) {
  try {
    const res = await fetch(`/api/scan/${id}`);
    if (res.status === 404) {
      state.scanning = null;
      updateScanButton();
      $("#scanBanner").hidden = true;
      return toast("Scan tidak ditemukan");
    }
    if (!res.ok) throw Error();
    const s = await res.json(), progress = s.progress;
    const active = ["queued","running"].includes(s.status);
    const entries = Object.entries(progress.sources || {});
    const label = {queued:"Dalam antrean",running:"Memindai",cancelled:"Dibatalkan",error:"Scan gagal",done:entries.some(([,v])=>failed(v))?"Sebagian sumber gagal":"Scan selesai"};
    $("#bannerTitle").textContent = `${label[s.status]} · ${clock((s.finished_at || Date.now()/1000)-s.created_at)}`;
    $("#bannerSrc").innerHTML = entries.map(([k,v]) => {
      const info = v.status==="berjalan" && v.total ? `${v.stage} ${v.current}/${v.total}` : v.status;
      return `<span title="${esc(v.error || "")}">${SRC[k]} · ${esc(info)} · ${v.count} kos ${!active && failed(v) ? retryButton(id,k) : ""}</span>`;
    }).join("");
    $("#cancel").hidden = !active;
    $("#dismiss").hidden = active;
    if (progress.version !== version) {
      if (!await loadItems(false)) throw Error();
      version = progress.version;
    }
    if (!active) {
      state.scanning = null;
      updateScanButton();
      render();
      await loadScans().catch(() => toast("Riwayat belum bisa diperbarui"));
      return;
    }
  } catch { $("#bannerTitle").textContent = "Koneksi terputus, mencoba lagi…"; }
  if (state.scanning === id) setTimeout(() => pollScan(id,version), 2000);
}

let loadSeq = 0, loadingN = 0;
function setLoading(on, label) {
  loadingN = Math.max(0, loadingN + (on ? 1 : -1));
  const busy = loadingN > 0;
  $("#listLoading").hidden = !busy;
  if (label) $("#listLoading span").textContent = label;
  $("#results").classList.toggle("loading", busy && !state.scanning);
}
async function loadItems(fit) {
  const seq = ++loadSeq;
  const ids = [...state.selectedScans], sl = slMode();
  if (!ids.length && !sl) { state.items = []; state.byId.clear(); render(); return true; }

  // background polls during a scan that already shows results stay quiet (the scan banner covers them)
  const show = !state.items.length;
  if (show) setLoading(true, sl ? "Memuat shortlist dari semua area…" : state.scanning ? "Menunggu hasil pertama scan…" : `Memuat data scan #${ids.join(", #")}…`);
  let items;
  try {
    const res = await fetch(`/api/kos?scan_ids=${ids.join(",")}${sl ? "&shortlist=1" : ""}`);
    if (!res.ok) throw Error();
    items = await res.json();
  }
  catch { toast("Gagal memuat data"); return; }
  finally { if (show) setLoading(false); }
  if (seq !== loadSeq) return true; // a newer request (other scan selection) superseded this one
  const aliases = new Map(items.flatMap(k => k.members.map(m => [m.id,k.id])));
  state.compare = [...new Set(state.compare.map(id => aliases.get(id) || id))];
  LS.set("compare", state.compare);
  if (state.detail && aliases.has(state.detail)) {
    state.detail = aliases.get(state.detail);
  }
  state.items = items;
  state.byId = new Map(items.map((k) => [k.id, k]));
  rescore();
  render(fit);
  return true;
}

const lin = (x, full, zero) => (x <= full ? 1 : x >= zero ? 0 : (zero - x) / (zero - full));
function rescore() {
  const sc = state.cfg.scoring, W = sc.match_weights;
  const req = $$("#facReq input:checked").map((i) => i.value);
  for (const k of state.items) {
    const bm = k.match.blended_minutes;
    const lokasi = +(W.lokasi * lin(bm, sc.loc_full, sc.loc_zero)).toFixed(1);
    const harga = k.price == null ? 8 : +(5 + 20 * lin(k.price, sc.price_full, sc.price_low)).toFixed(1);
    const fas = req.length ? +(W.fasilitas_wajib * req.filter((f) => k.facilities.includes(f)).length / req.length).toFixed(1) : W.fasilitas_wajib;
    const kel = +(k.completeness.score * W.kelengkapan / 100).toFixed(1);
    k.match = { score: Math.round(lokasi + harga + fas + kel), parts: { lokasi, harga, fasilitas_wajib: fas, kelengkapan: kel }, blended_minutes: bm };
  }
}

/* ============ filters ============ */
const price = id => Number($("#"+id).value.replace(/[^0-9]/g,""));
const controls = () => $$(".filters input, #sort");
function filterValues() {
  return Object.fromEntries(controls().map(el => [el.id || el.parentNode.parentNode.id + el.value,
    el.type === "checkbox" ? el.checked : el.value]));
}
function applyFilters(values) {
  for (const el of controls()) {
    const value = values[el.id || el.parentNode.parentNode.id + el.value];
    if (value == null) continue;
    if (el.type === "checkbox") el.checked = value;
    else el.value = value;
  }
  state.showMinimal = false;
  updateFilters();
}
function updateFilters() {
  for (const [key, label] of [["Axa","axa"],["Ceo","ceo"],["Palma","palma"],["Blend","blend"],["Data","data"]]) {
    $("#"+label+"Val").textContent = $("#f"+key).value + (key === "Data" ? "" : " mnt");
  }
  for (const id of ["fMin","fMax"]) $("#"+id).value = rp(price(id));
  LS.set("filters", filterValues());
  updateChips();
  rescore();
  render();
}
function bindFilters() {
  for (const id of ["fMin","fMax"]) {
    const el = $("#"+id);
    el.type = "text";
    el.inputMode = "numeric";
    el.maxLength = 18;
    el.onfocus = () => el.select();
  }
  const defaults = filterValues();
  defaults.viewport = false;
  for (const input of $$("#facReq input")) defaults["facReq"+input.value] = state.cfg.scoring.default_required.includes(input.value);
  $(".filters").onchange = updateFilters;
  $(".filters").oninput = e => {
    if (e.target.type === "range") {
      state.showMinimal = false;
      updateFilters();
    }
  };
  $("#sort").onchange = updateFilters;
  $("#reset").onclick = () => applyFilters(defaults);
  $$(".filters .pop").forEach(pop => {
    const b = document.createElement("button");
    b.className = "link";
    b.textContent = "Reset bagian ini";
    b.onclick = () => {
      const values = {};
      for (const el of $$("input",pop)) {
        const key = el.id || el.parentNode.parentNode.id + el.value;
        values[key] = defaults[key];
      }
      applyFilters(values);
    };
    pop.append(b);
  });
  $("#chipShort").onclick = () => {
    setCollapsed(false);
    closeDetail();
    $("#chipShort").classList.toggle("on");
    loadItems(true);
  };
  $("#showMinimal").onclick = () => { state.showMinimal = !state.showMinimal; render(); };
  applyFilters(LS.get("filters",{}));
}

function updateChips() {
  const g = $$("#genderChecks input:checked").map((i) => i.value);
  const isDefault = g.join() === "putra,campur,unknown";
  $("#chipTipe").classList.toggle("on", !isDefault);
  $("#chipTipe").textContent = isDefault ? "Tipe" : g.map((x) => (x === "unknown" ? "Belum jelas" : GENDER[x])).join(", ") || "Tipe: –";
  $("#chipHarga").classList.add("on");
  $("#chipHarga").textContent = price("fMin") > price("fMax") ? "Periksa harga" : `Harga ${jt(price("fMin"))}–${jt(price("fMax"))}`;
  const must = $$("#facMust input:checked").length;
  $("#chipFas").classList.toggle("on", must > 0);
  $("#chipFas").textContent = must ? `Fasilitas · ${must}` : "Fasilitas";
  const t = +$("#fAxa").value < 90 || +$("#fCeo").value < 120 || +$("#fPalma").value < 90 || +$("#fBlend").value < 90;
  $("#chipWaktu").classList.toggle("on", t);
  const limits = [["Axa","AXA"],["Ceo","CEO"],["Palma","Palma"],["Blend","Gabungan"]]
    .filter(([key]) => +$("#f"+key).value < +$("#f"+key).max);
  $("#chipWaktu").textContent = limits.length ? limits.map(([key,label]) => label+" ≤ "+$("#f"+key).value+" mnt").join(", ") : "Waktu";
  $("#chipData").classList.toggle("on", +$("#fData").value > 0);
  $("#chipData").textContent = `Data ≥ ${$("#fData").value}`;
}

const slMode = () => $("#chipShort").classList.contains("on");
function filteredItems() {
  if (slMode()) return state.items.filter(k => k.shortlist?.status);
  const genders = new Set($$("#genderChecks input:checked").map(i => i.value));
  const must = $$("#facMust input:checked").map(i => i.value);
  const min = price("fMin"), max = price("fMax"), unknown = $("#fNoPrice").checked;
  const bounds = $("#viewport").checked ? map.getBounds() : null;
  const [axa,ceo,palma,blend] = ["Axa","Ceo","Palma","Blend"].map(id => +$("#f"+id).value);
  return state.items.filter(k => {
    const t = k.travel.offices;
    return genders.has(k.gender) && (!bounds || bounds.contains([k.lat,k.lng]))
      && (k.price == null ? unknown : k.price >= min && k.price <= max)
      && must.every(f => k.facilities.includes(f))
      && t.axa.minutes <= axa && t.ceo.minutes <= ceo && t.palma.minutes <= palma && k.match.blended_minutes <= blend;
  });
}

const SORTS = {
  match: (a, b) => b.match.score - a.match.score || b.completeness.score - a.completeness.score,
  blend: (a, b) => a.match.blended_minutes - b.match.blended_minutes,
  axa: (a, b) => a.travel.offices.axa.minutes - b.travel.offices.axa.minutes,
  palma: (a, b) => a.travel.offices.palma.minutes - b.travel.offices.palma.minutes,
  price: (a, b) => (a.price ?? 1e12) - (b.price ?? 1e12),
  rating: (a, b) => (b.rating ?? 0) - (a.rating ?? 0) || b.reviews - a.reviews,
};

/* ============ render ============ */
function render(fit) {
  if (!state.cfg) return;
  const base = filteredItems();
  const thr = +$("#fData").value;
  const sl = slMode();
  const minimal = sl ? [] : base.filter((k) => k.completeness.score < thr);

  state.shown = (state.showMinimal || sl ? base : base.filter((k) => k.completeness.score >= thr)).sort(SORTS[$("#sort").value]);

  $("#resultTitle").textContent = sl ? `${state.shown.length} tersimpan` : `${state.shown.length} kos`;
  $("#filtered").textContent = sl ? "Semua area tanpa filter" : state.items.length ? `${state.items.length - state.shown.length} dari ${state.items.length} kos tersaring` : "";
  const sm = $("#showMinimal");
  sm.hidden = !minimal.length;
  sm.textContent = state.showMinimal ? "Sembunyikan data minim" : `Lihat ${minimal.length} kos dengan data minim`;
  $("#empty").hidden = !!(state.items.length || state.scanning || loadingN || sl);
  if (!$("#empty").hidden) {
    $("#empty h3").textContent = state.selectedScans.size ? "Belum ada hasil di area ini" : "Pilih area pencarian";
    $("#empty p").textContent = state.selectedScans.size
      ? "Periksa status sumber di Riwayat atau coba radius yang lebih luas."
      : "Cari lokasi tersimpan atau tandai titik di peta. Atur radius dan harga, lalu tekan Scan area.";
  }
  if ((state.items.length || sl) && !state.shown.length) {
    $("#grid").innerHTML = sl
      ? '<div class="empty">Shortlist kosong. Gunakan tombol simpan pada daftar kos.</div>'
      : '<div class="empty">Tidak ada kos yang sesuai. Periksa batas harga, waktu tempuh, atau kelengkapan data.<br><button class="link" id="clearFilters">Reset filter</button></div>';
    if (!sl) $("#clearFilters").onclick = () => $("#reset").click();
    state.cards.clear();
  } else renderCards();
  renderMarkers();
  if (fit && state.shown.length) map.fitBounds(L.latLngBounds(state.shown.map((k) => [k.lat, k.lng])), { padding: [40, 40], maxZoom: 16 });
  renderTray();
  if (state.detail) {
    const i = state.shown.findIndex(k => k.id === state.detail);
    $("#prev").disabled = i <= 0;
    $("#next").disabled = i < 0 || i === state.shown.length - 1;
    $("#dCmp").checked = state.compare.includes(state.detail);
  }
}

function sig(k) { return [k.name,k.lat,k.lng,k.gender,k.facilities.join(),k.photos.join(),k.rating,k.reviews,k.match.score, k.completeness.score, k.shortlist && k.shortlist.status, state.compare.includes(k.id), k.photos.length, k.price].join("|"); }

function renderCards() {
  const grid = $("#grid");
  const scroll = $("#results").scrollTop;
  const anchor = state.scanning && scroll > 0 && !state.detail
    ? [...grid.children].find(el => el.offsetTop >= scroll) : null;
  const offset = anchor?.offsetTop;
  if (grid.querySelector(".empty")) grid.innerHTML = "";
  const keep = new Set(state.shown.map((k) => k.id));
  for (const [id, el] of state.cards) if (!keep.has(id)) { el.remove(); state.cards.delete(id); }
  state.shown.forEach((k, i) => {
    let el = state.cards.get(k.id);
    const s = sig(k);
    if (!el || el.dataset.sig !== s) {
      const fresh = document.createElement("article");
      fresh.className = "card";
      fresh.dataset.id = k.id;
      fresh.dataset.sig = s;
      fresh.innerHTML = cardHTML(k);
      bindCard(fresh, k);
      if (el) el.replaceWith(fresh);
      el = fresh;
      state.cards.set(k.id, el);
    }
    if (grid.children[i] !== el) grid.insertBefore(el, grid.children[i] || null);
  });
  if (anchor?.isConnected) $("#results").scrollTop = scroll + anchor.offsetTop - offset;
}

function cardHTML(k) {
  const t = k.travel.offices;
  const idx = (state.photoIdx.get(k.id) || 0) % (k.photos.length || 1);
  const ph = k.photos.length
    ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(k.photos[idx])}" alt="">` +
      (k.photos.length > 1 ? `<button class="nav l" data-nav="-1" aria-label="Foto sebelumnya">${ICON.left}</button><button class="nav r" data-nav="1" aria-label="Foto berikutnya">${ICON.right}</button>
        <div class="dots">${k.photos.slice(0, 6).map((_, j) => `<i class="${j === Math.min(idx, 5) ? "on" : ""}"></i>`).join("")}</div>` : "")
    : `<div class="noimg">Tidak ada foto</div>`;
  const sl = k.shortlist && k.shortlist.status;
  const facilities = FAC_ORDER.filter(f => k.facilities.includes(f)).slice(0,3).map(shortFac);
  const size = k.members.find(m => m.room_size)?.room_size;
  return `<div class="ph">${ph}</div>
    <div class="body">
      <div class="row1"><button class="name" title="${esc(k.name)}">${esc(k.name)}</button>
        <button class="heart ${sl ? "on" : ""}" data-heart aria-pressed="${!!sl}" title="${sl ? "Hapus dari shortlist" : "Simpan ke shortlist"}">${ICON.heart}</button></div>
      <div class="price">${k.price ? rp(k.price) + "<small> / bulan</small>" : "Harga belum tersedia"}</div>
      <div class="meta">${[GENDER[k.gender],size && esc(size)+" m",...facilities].filter(Boolean).join(" · ")}</div>
      <div class="times">AXA ${t.axa.minutes} mnt · CEO ${t.ceo.minutes} mnt · Palma ${t.palma.minutes} mnt</div>
      <div class="row1"><span class="badge-match">${k.match.score}% cocok</span>
        ${k.rating ? `<span>Rating ${k.rating}</span>` : ""}
        <label class="cmp" data-cmp-wrap><input type="checkbox" data-cmp ${state.compare.includes(k.id) ? "checked" : ""}> Bandingkan</label></div>
    </div>`;
}
const shortFac = (f) => ({ km_dalam: "KM dalam", water_heater: "Air panas", parkir_motor: "Parkir", listrik: "Listrik" }[f] || state.cfg.facilities[f]);

function bindCard(el, k) {
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-nav],[data-heart],[data-cmp-wrap]")) return;
    if (e.target.tagName === "IMG" && k.photos.length) return openLightbox(k.photos, (state.photoIdx.get(k.id) || 0) % k.photos.length);
    openDetail(k.id);
  });
  el.addEventListener("focusin", () => hlMarker(k.id,true));
  el.addEventListener("focusout", () => hlMarker(k.id,false));
  el.addEventListener("mouseenter", () => hlMarker(k.id, true));
  el.addEventListener("mouseleave", () => hlMarker(k.id, false));
  $$("[data-nav]", el).forEach((b) => b.addEventListener("click", () => {
    const n = (((state.photoIdx.get(k.id) || 0) + +b.dataset.nav) % k.photos.length + k.photos.length) % k.photos.length;
    state.photoIdx.set(k.id, n);
    $(".ph img", el).src = k.photos[n];
    $$(".dots i", el).forEach((d, j) => d.classList.toggle("on", j === Math.min(n, 5)));
  }));
  $("[data-heart]", el).addEventListener("click", () => {
    k = state.byId.get(k.id);
    const on = k.shortlist && k.shortlist.status;
    saveShortlist(k, on ? null : "baru", (k.shortlist && k.shortlist.note) || "");
  });
  $("[data-cmp]", el).addEventListener("change", (e) => toggleCompare(k.id, e.target.checked, e.target));
}

function renderMarkers() {
  const keep = new Set(state.shown.map((k) => k.id));
  const toRemove = [], toAdd = [];
  for (const [id, m] of state.markers) if (!keep.has(id)) { toRemove.push(m); state.markers.delete(id); }
  for (const k of state.shown) {
    const s = [k.lat,k.lng,k.name,k.price,k.match.score,k.shortlist?.status].join("|");
    let m = state.markers.get(k.id);
    if (m && m._sig === s) continue;
    if (m) toRemove.push(m);
    m = L.marker([k.lat, k.lng], { icon: markerIcon(k), title: k.name, riseOnHover: true });
    m._sig = s;
    m.on("click", () => openDetail(k.id));
    m.on("mouseover mouseout", e => state.cards.get(k.id)?.classList.toggle("active",e.type === "mouseover"));
    m.bindTooltip(`<b>${esc(k.name)}</b><br>${k.price ? rp(k.price) : "harga ?"} · Cocok ${k.match.score}`, { direction: "top", offset: [0, -12] });
    state.markers.set(k.id, m);
    toAdd.push(m);
  }
  if (toRemove.length) cluster.removeLayers(toRemove);
  if (toAdd.length) cluster.addLayers(toAdd);
  if (state.detail) hlMarker(state.detail,true);
}
function markerIcon(k) {
  const sl = k.shortlist && k.shortlist.status ? " sl" : "";
  return L.divIcon({ className: "", iconSize: null, html: `<div class="mk${sl}" >${k.price ? jt(k.price) : "Kos"}</div>` });
}
function hlMarker(id, on) {
  const m = state.markers.get(id);
  on ||= state.detail === id;
  const parent = m && cluster.getVisibleParent(m);
  if (parent && parent !== m) {
    const selected = state.markers.get(state.detail);
    parent.getElement()?.classList.toggle("hl", !!on || !!selected && cluster.getVisibleParent(selected) === parent);
    return;
  }
  const el = m?.getElement();
  if (el) { const d = el.querySelector(".mk"); d && d.classList.toggle("hl", on); m.setZIndexOffset(on ? 3000 : 0); }
}
/* ============ shortlist ============ */
async function saveShortlist(k, status, note) {
  const key = k.shortlist?.kos_id || k.id;
  try { await post("/api/shortlist", {kos_id:key,status,note}); }
  catch(e) { toast(e.message); return false; }
  const current = state.items.find(item => item.members.some(m => m.id === key)) || k;
  current.shortlist = k.shortlist = status || note ? {kos_id:key,status,note} : null;
  toast(status ? "Disimpan ke shortlist" : note ? "Catatan disimpan" : "Dihapus dari shortlist");
  render();
  refreshShortlistCount();
  return true;
}
async function refreshShortlistCount() {
  const n = (await (await fetch("/api/shortlist")).json()).length;
  $("#chipShort").innerHTML = ICON.heart + (n ? `Shortlist · ${n}` : "Shortlist");
}

/* ============ detail ============ */
const waLink = (p) => { let d = (p || "").replace(/\D/g, ""); if (d.startsWith("0")) d = "62" + d.slice(1); return d.startsWith("628") ? `https://wa.me/${d}` : null; };

function scoreRows(parts, weights) {
  return Object.entries(parts).map(([key, v]) => {
    const max = weights[key];
    return `<div class="score-row"><span>${esc(PART_LABEL[key] || key)}</span><span>${v} / ${max}</span><div class="b"><i style="width:${Math.min(100, (v / max) * 100)}%"></i></div></div>`;
  }).join("");
}

function openDetail(id) {
  const k = state.byId.get(id);
  if (!k) return;
  closePops();
  const t = k.travel.offices, sc = state.cfg.scoring, wa = waLink(k.phone), sl = k.shortlist || {};
  const n = k.photos.length;
  const gal = n ? `<div class="gal n${Math.min(n, 4) < 4 ? Math.min(n, 3) : ""}">` + k.photos.slice(0, 5).map((u, i) =>
      i === 4 && n > 5 ? `<div class="more" data-i="4"><img referrerpolicy="no-referrer" src="${esc(u)}" data-i="4"><span>+${n - 4} foto</span></div>`
        : `<img referrerpolicy="no-referrer" src="${esc(u)}" data-i="${i}" alt="">`).join("") + `</div>`
    : `<div class="gal-empty">Tidak ada foto dari sumber mana pun.</div>`;
  const trip = (o, label) => `<dt>${label}</dt><dd><b>${o.minutes} mnt</b> tercepat
      ${o.transit ? `<div class="opt">Transit · ${o.transit.minutes} mnt · ${esc(o.transit.route)}</div>` : ""}
      ${o.direct ? `<div class="opt">Langsung · ${o.direct.minutes} mnt · ${esc(o.direct.route)}</div>` : ""}</dd>`;
  const facs = FAC_ORDER.slice(0, 10).map((f) => `<div class="${k.facilities.includes(f) ? "" : "no"}">${ICON[f] || ""}${esc(state.cfg.facilities[f])}</div>`).join("");
  $("#detailBody").innerHTML = `
    <h2>${esc(k.name)}</h2>
    <div class="facs"><span class="tag ${k.gender}">${GENDER[k.gender]}</span>
      ${k.rating ? `<span class="tag">Rating ${k.rating} · ${k.reviews} ulasan</span>` : ""}
      ${k.sources.map((s) => `<span class="tag">${SRC[s]}</span>`).join("")}
      <span class="tag">${esc(k.address || "")}</span></div>
    ${gal}
    <div class="dgrid">
      <div>
        <div class="sec"><h3>Perjalanan</h3><dl class="route">${trip(t.axa, "AXA Tower")}${trip(t.ceo, "CEO Building")}${t.palma ? trip(t.palma, "Menara Palma") : ""}
          <dt>Gabungan</dt><dd><b>${k.match.blended_minutes} mnt</b> <span class="opt">(60% AXA + 40% CEO)</span></dd>
          <dt>Stasiun</dt><dd>${esc(k.travel.nearest_station.name)} · ${k.travel.nearest_station.meters} m</dd></dl>
          <p class="hint">Estimasi kasar, bukan data real-time.</p></div>
        <div class="sec"><h3>Fasilitas</h3><div class="facgrid">${facs}</div></div>
        <div class="sec"><h3>Listing di sumber (${k.members.length})</h3>
          ${k.members.map((m) => `<div class="src"><b>${esc(m.name)}</b><br>
            <span class="hint">${SRC[m.source]} · ${m.fetched_at ? new Date(m.fetched_at*1000).toLocaleString("id-ID") : ""} · ${GENDER[m.gender] || m.gender}${m.price ? ` · ${rp(m.price)} ${esc(m.price_note || "")}` : ""}${m.room_size ? ` · kamar ${esc(m.room_size)} m` : ""}</span>
            ${m.description ? `<div class="desc" style="margin-top:6px">${esc(m.description)}</div>` : ""}
            ${m.url ? `<div style="margin-top:6px"><a target="_blank" rel="noopener" href="${esc(m.url)}">Buka di ${SRC[m.source]}</a></div>` : ""}</div>`).join("")}
        </div>
      </div>
      <aside class="side">
        <div class="price">${k.price ? rp(k.price) : "Harga belum ada"}${k.price_max && k.price_max !== k.price ? `<small> – ${rp(k.price_max)}</small>` : ""}<small>${k.price ? " /bulan" : ""}</small></div>
        <div class="acts">
          ${wa ? `<a class="wa" target="_blank" rel="noopener" href="${wa}">Chat WhatsApp</a>` : ""}
          ${k.phone ? `<a href="tel:${esc(k.phone)}">Telepon ${esc(k.phone)}</a>` : `<div class="off">Nomor tidak tersedia${k.sources.includes("mamikos") ? " · chat lewat Mamikos" : ""}</div>`}
          <a target="_blank" rel="noopener" href="https://www.google.com/maps/dir/?api=1&destination=${k.lat},${k.lng}">Rute di Google Maps</a>
        </div>
        <label class="field">Status shortlist<select id="slStatus">${STATUS.map(([v, l]) => `<option value="${v}" ${(sl.status || "") === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
        <textarea aria-label="Catatan" id="slNote" rows="3" placeholder="Catatan: hasil chat, jadwal survei, minus…">${esc(sl.note || "")}</textarea>
        <button class="btn block" id="slSave" style="margin-top:8px">Simpan</button>
        <label class="check" style="margin-top:10px"><input type="checkbox" id="dCmp" ${state.compare.includes(k.id) ? "checked" : ""}> Tambahkan ke perbandingan</label>
        <div class="scores">
          <div class="big"><div><b style="color:${matchColor(k.match.score)}">${k.match.score}</b><span>Skor cocok</span></div><div><b>${k.completeness.score}</b><span>Kelengkapan data</span></div></div>
          <h4 style="margin:10px 0 4px">Skor cocok</h4>${scoreRows(k.match.parts, sc.match_weights)}
          <h4 style="margin:12px 0 4px">Kelengkapan data</h4>${scoreRows(k.completeness.parts, sc.completeness_weights)}
        </div>
      </aside>
    </div>`;
  $$(".gal img", $("#detailBody")).forEach((img) => img.addEventListener("click", () => openLightbox(k.photos, +img.dataset.i)));
  $$(".gal img").forEach((img,i) => {
    img.alt = "Foto kos "+(i+1);
    img.tabIndex = 0;
    img.setAttribute("role","button");
    img.onkeydown = e => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); img.click(); }
    };
  });
  $("#slSave").addEventListener("click", async e => {
    const button = e.currentTarget;
    button.disabled = true;
    if (await saveShortlist(k, $("#slStatus").value || null, $("#slNote").value)) button.textContent = "Tersimpan";
    button.disabled = false;
  });
  $("#slStatus").onchange = $("#slNote").oninput = () => $("#slSave").textContent = "Simpan";
  $("#dCmp").addEventListener("change", (e) => toggleCompare(state.detail, e.target.checked, e.target));
  if (state.detail) closeDetail(false);
  state.detail = id;
  setCollapsed(false);
  $("#results").hidden = true;
  $("#detailModal").hidden = false;
  $("#detailModal").scrollTop = 0;
  $("#back").focus({preventScroll:true});
  const index = state.shown.findIndex(item => item.id === id);
  $("#prev").disabled = index <= 0;
  $("#next").disabled = index < 0 || index === state.shown.length-1;
  if (!map.getBounds().contains([k.lat,k.lng])) map.panTo([k.lat,k.lng], {animate:false});
  hlMarker(id, true);
}

function openModal(sel) { $(sel).hidden = false; document.body.style.overflow = "hidden"; $("[data-close]",$(sel)).focus(); }
function closeModal(el) { el.hidden = true; document.body.style.overflow = ""; $("#compareOpen").focus(); }
$$(".modal").forEach((m) => {
  m.addEventListener("click", (e) => { if (e.target === m || e.target.closest("[data-close]")) closeModal(m); });
});

/* ============ compare ============ */
function toggleCompare(id, on, input) {
  const c = state.compare.filter((x) => x !== id && state.byId.has(x));
  if (on) {
    if (c.length >= 4) { toast("Maksimal 4 kos untuk dibandingkan"); if (input) input.checked = false; return; }
    c.push(id);
  }
  state.compare = c;
  LS.set("compare", c);
  render();
}
function renderTray() {
  const items = state.compare.map((id) => state.byId.get(id)).filter(Boolean);
  $("#compareTray").hidden = !items.length;
  $("#compareThumbs").innerHTML = items.map((k) => k.photos[0] ? `<img referrerpolicy="no-referrer" src="${esc(k.photos[0])}" title="${esc(k.name)}">` : `<div class="t0" title="${esc(k.name)}"></div>`).join("");
  $("#compareOpen").textContent = `Bandingkan (${items.length})`;
  $("#compareOpen").disabled = items.length < 2;
}
$("#compareClear").addEventListener("click", () => { state.compare = []; LS.set("compare", []); render(); });
$("#compareOpen").addEventListener("click", () => {
  const ks = state.compare.map((id) => state.byId.get(id)).filter(Boolean);
  const best = (vals, mode) => {
    const nums = vals.filter((v) => v != null);
    if (nums.length < 2) return () => false;
    const target = mode === "min" ? Math.min(...nums) : Math.max(...nums);
    return (v) => v === target;
  };
  const row = (label, vals, fmt, mode) => {
    const isBest = mode ? best(vals, mode) : () => false;
    return `<tr class="${typeof vals[0] === "boolean" && new Set(vals).size > 1 ? "diff" : ""}"><th>${label}</th>${vals.map((v, i) => `<td class="${isBest(v) ? "best" : ""}">${fmt(v, ks[i])}</td>`).join("")}</tr>`;
  };
  const yes = (b) => (b ? `<span class="yes">Ya</span>` : `<span class="no">Tidak tercatat</span>`);
  let html = `<tr><th></th>${ks.map((k) => `<td>${k.photos[0] ? `<img referrerpolicy="no-referrer" src="${esc(k.photos[0])}" data-cmpimg="${esc(k.id)}">` : ""}<div style="margin-top:6px"><b>${esc(k.name)}</b></div></td>`).join("")}</tr>`;
  html += row("Skor cocok", ks.map((k) => k.match.score), (v) => v, "max");
  html += row("Kelengkapan data", ks.map((k) => k.completeness.score), (v) => v, "max");
  html += row("Harga /bulan", ks.map((k) => k.price ?? null), (v) => rp(v), "min");
  html += row("Ke AXA", ks.map((k) => k.travel.offices.axa.minutes), (v, k) => `<b>${v} mnt</b><div class="hint">${esc(k.travel.offices.axa.route)}</div>`, "min");
  html += row("Ke CEO", ks.map((k) => k.travel.offices.ceo.minutes), (v, k) => `<b>${v} mnt</b><div class="hint">${esc(k.travel.offices.ceo.route)}</div>`, "min");
  html += row("Ke Menara Palma", ks.map((k) => k.travel.offices.palma.minutes), (v, k) => `<b>${v} mnt</b><div class="hint">${esc(k.travel.offices.palma.route)}</div>`, "min");
  html += row("Gabungan 60:40", ks.map((k) => k.match.blended_minutes), (v) => `${v} mnt`, "min");
  html += row("Stasiun terdekat", ks.map((k) => k.travel.nearest_station.meters), (v, k) => `${esc(k.travel.nearest_station.name)} · ${v} m`, "min");
  html += row("Tipe", ks.map((k) => k.gender), (v) => GENDER[v]);
  html += row("Rating", ks.map((k) => k.rating ?? null), (v, k) => (v ? `Rating ${v} (${k.reviews})` : "–"), "max");
  for (const f of FAC_ORDER.slice(0, 8)) html += row(esc(state.cfg.facilities[f]), ks.map((k) => k.facilities.includes(f)), yes);
  html += row("Kontak", ks.map((k) => k.phone), (v) => (v ? `<a href="${waLink(v) || "tel:" + esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : "–"));
  html += row("Sumber", ks.map((k) => k.members), (ms) => ms.map((m) => m.url ? `<a target="_blank" rel="noopener" href="${esc(m.url)}">${SRC[m.source]}</a>` : SRC[m.source]).join("<br>"));
  $("#compareTable").innerHTML = html;
  $$("[data-cmpimg]").forEach((img) => img.addEventListener("click", () => openLightbox(state.byId.get(img.dataset.cmpimg).photos, 0)));
  openModal("#compareModal");
});

/* ============ lightbox (zoom + pan, no library) ============ */
const lb = { photos: [], i: 0, s: 1, x: 0, y: 0, pointers: new Map(), pinch: null, drag: null };
function openLightbox(photos, i) {
  if (!photos || !photos.length) return;
  lb.photos = photos; lb.i = i;
  $("#lightbox").hidden = false;
  $("#lbStrip").innerHTML = photos.map((u, j) => `<img referrerpolicy="no-referrer" src="${esc(u)}" data-j="${j}">`).join("");
  $$("#lbStrip img").forEach((im) => im.addEventListener("click", () => lbShow(+im.dataset.j)));
  lbShow(i);
}
function lbShow(i) {
  lb.i = (i + lb.photos.length) % lb.photos.length;
  $("#lbImg").src = lb.photos[lb.i];
  $("#lbCount").textContent = `${lb.i + 1} / ${lb.photos.length}`;
  $$("#lbStrip img").forEach((im, j) => im.classList.toggle("on", j === lb.i));
  const on = $("#lbStrip img.on"); on && on.scrollIntoView({ block: "nearest", inline: "center" });
  lbReset();
}
function lbApply() {
  $("#lbImg").style.transform = `translate(${lb.x}px, ${lb.y}px) scale(${lb.s})`;
  $("#lbStage").classList.toggle("zoomed", lb.s > 1.01);
}
function lbReset() { lb.s = 1; lb.x = 0; lb.y = 0; lbApply(); }
// zoom keeping the point (cx, cy) – in image-local coords before transform – under the cursor
function lbZoomAt(factor, clientX, clientY) {
  const img = $("#lbImg").getBoundingClientRect();
  const ns = Math.min(6, Math.max(1, lb.s * factor));
  if (clientX == null) { const st = $("#lbStage").getBoundingClientRect(); clientX = st.left + st.width / 2; clientY = st.top + st.height / 2; }
  // point under cursor relative to the image's untransformed origin
  const ox = img.left - lb.x, oy = img.top - lb.y;
  const px = (clientX - ox - lb.x) / lb.s, py = (clientY - oy - lb.y) / lb.s;
  lb.x = clientX - ox - px * ns;
  lb.y = clientY - oy - py * ns;
  lb.s = ns;
  if (ns === 1) { lb.x = 0; lb.y = 0; }
  lbApply();
}
const stage = $("#lbStage");
stage.addEventListener("wheel", (e) => { e.preventDefault(); lbZoomAt(e.deltaY < 0 ? 1.2 : 1 / 1.2, e.clientX, e.clientY); }, { passive: false });
stage.addEventListener("dblclick", (e) => (lb.s > 1.01 ? lbReset() : lbZoomAt(2.5, e.clientX, e.clientY)));
stage.addEventListener("pointerdown", (e) => {
  stage.setPointerCapture(e.pointerId);
  lb.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lb.pointers.size === 2) {
    const [a, b] = [...lb.pointers.values()];
    lb.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: lb.s };
    lb.drag = null;
  } else if (lb.s > 1.01) { lb.drag = { x: e.clientX - lb.x, y: e.clientY - lb.y }; stage.classList.add("dragging"); }
});
stage.addEventListener("pointermove", (e) => {
  if (!lb.pointers.has(e.pointerId)) return;
  lb.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (lb.pinch && lb.pointers.size === 2) {
    const [a, b] = [...lb.pointers.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    lbZoomAt((lb.pinch.s * d / lb.pinch.d) / lb.s, (a.x + b.x) / 2, (a.y + b.y) / 2);
  } else if (lb.drag) { lb.x = e.clientX - lb.drag.x; lb.y = e.clientY - lb.drag.y; lbApply(); }
});
const endPointer = (e) => { lb.pointers.delete(e.pointerId); if (lb.pointers.size < 2) lb.pinch = null; if (!lb.pointers.size) { lb.drag = null; stage.classList.remove("dragging"); } };
stage.addEventListener("pointerup", endPointer);
stage.addEventListener("pointercancel", endPointer);
$("#lbIn").addEventListener("click", () => lbZoomAt(1.4));
$("#lbOut").addEventListener("click", () => lbZoomAt(1 / 1.4));
$("#lbReset").addEventListener("click", lbReset);
$("#lbPrev").addEventListener("click", () => lbShow(lb.i - 1));
$("#lbNext").addEventListener("click", () => lbShow(lb.i + 1));
$("#lbClose").addEventListener("click", () => ($("#lightbox").hidden = true));

document.addEventListener("keydown", (e) => {
  if (state.picking && e.key === "Escape") return exitPick();
  if (!$("#lightbox").hidden) {
    if (e.key === "Escape") $("#lightbox").hidden = true;
    else if (e.key === "ArrowLeft") lbShow(lb.i - 1);
    else if (e.key === "ArrowRight") lbShow(lb.i + 1);
    else if (e.key === "+" || e.key === "=") lbZoomAt(1.4);
    else if (e.key === "-") lbZoomAt(1 / 1.4);
    return;
  }
  if (e.key === "Escape") {
    if (!$("#compareModal").hidden) closeModal($("#compareModal"));
    else if ($(".pop.open")) {
      if ($("#suggest.open")) revertLocation();
      closePops();
    }
    else closeDetail();
    return;
  }
  if (e.ctrlKey || e.altKey || e.metaKey || !$("#compareModal").hidden || e.target.closest("input,select,textarea,[contenteditable],#map,#split")) return;
  if (e.key === "/") { e.preventDefault(); $("#preset").focus(); return; }
  const active = state.detail || e.target.closest(".card")?.dataset.id || state.cursor;
  const index = state.shown.findIndex(k => k.id === active);
  if (e.key === "ArrowDown" || e.key === "ArrowUp") {
    e.preventDefault();
    const k = state.shown[index + (e.key === "ArrowDown" ? 1 : -1)];
    if (!k) return;
    if (state.detail) return openDetail(k.id);
    state.cursor = k.id;
    $(".name",state.cards.get(k.id)).focus();
  }
  if (index < 0) return;
  if (e.key === "Enter" && !e.target.closest("button,a")) openDetail(active);
  if (e.key.toLowerCase() === "c") toggleCompare(active,!state.compare.includes(active));
  if (e.key.toLowerCase() === "s") {
    const k = state.byId.get(active);
    const status = k.shortlist?.status ? null : "baru";
    saveShortlist(k,status,state.detail ? $("#slNote").value : k.shortlist?.note || "").then(ok => {
      if (ok && state.detail === active) $("#slStatus").value = status || "";
    });
  }
});

/* ============ export & toast ============ */
$("#exportBtn").addEventListener("click", async () => {
  if (!state.shown.length) return toast("Tidak ada data untuk diekspor");
  const r = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: state.shown.map((k) => k.id), scan_ids: [...state.selectedScans] }) });
  if (!r.ok) return toast("Ekspor gagal");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = `kos-map-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  toast(`${state.shown.length} kos diekspor`);
});
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2200); }

function closeDetail(focus = true) {
  const id = state.detail;
  if (!id) return;
  state.detail = null;
  hlMarker(id,false);
  $("#detailModal").hidden = true;
  $("#results").hidden = false;
  const card = state.cards.get(id);
  if (focus && card) $(".name",card).focus({preventScroll:true});
}
$("#back").onclick = () => closeDetail();
for (const [button, delta] of [["#prev",-1],["#next",1]]) {
  $(button).onclick = () => {
    const i = state.shown.findIndex(k => k.id === state.detail);
    if (i >= 0) openDetail(state.shown[i+delta]?.id);
  };
}
function setCollapsed(on) {
  $(".layout").classList.toggle("collapsed", on);
  const button = $("#collapse");
  button.title = on ? "Tampilkan daftar" : "Sembunyikan daftar";
  button.setAttribute("aria-label",button.title);
}
$("#collapse").onclick = () => setCollapsed(!$(".layout").classList.contains("collapsed"));
$("#zoomIn").onclick = () => map.zoomIn();
$("#zoomOut").onclick = () => map.zoomOut();
$("#fit").onclick = () => {
  if (state.shown.length) render(true);
  else if (circle) fitArea();
  else map.setView([-6.245,106.812],13);
};
const split = $("#split");
function resizePanel(n) {
  n = Math.min(65,Math.max(30,n));
  split.setAttribute("aria-valuenow", Math.round(n));
  $(".layout").style.setProperty("--width", n+"%");
  LS.set("width",n);
}
resizePanel(LS.get("width",40));
split.onpointerdown = e => split.setPointerCapture(e.pointerId);
split.onpointermove = e => {
  if (split.hasPointerCapture(e.pointerId)) resizePanel(100*e.clientX/innerWidth);
};
split.onkeydown = e => {
  if (["ArrowLeft","ArrowRight"].includes(e.key)) resizePanel(LS.get("width",40)+(e.key === "ArrowRight"?2:-2));
};
new ResizeObserver(() => map.invalidateSize({animate:false})).observe($("#mapWrap"));
loadConfig().catch(e => { console.error(e); toast("Gagal memuat data. Muat ulang halaman."); });
