"use strict";
/* Kos Map v2 – property-app style UI. Vanilla JS + Leaflet. */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const rp = (n) => (n == null ? "–" : "Rp" + Math.round(n).toLocaleString("id-ID"));
const jt = (n) => (n == null ? "?" : (n / 1e6).toFixed(n % 1e6 === 0 ? 0 : 1).replace(".", ",") + "jt");
const debounce = (fn, ms = 150) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
const GENDER = { putra: "Putra", campur: "Campur", unknown: "Tipe belum jelas", putri: "Putri" };
const SRC = { mamikos: "Mamikos", gmaps: "Google Maps", rukita: "Rukita" };
const STATUS = [["", "Tidak di shortlist"], ["baru", "♡ Disimpan"], ["dihubungi", "Sudah dihubungi"], ["survei", "Jadwal survei"], ["pilih", "Kandidat kuat"], ["tolak", "Ditolak"]];
const PART_LABEL = { harga: "Harga", telepon: "Nomor telepon", foto: "Foto", ulasan: "Rating & ulasan", gender: "Tipe jelas",
  fasilitas: "Fasilitas ≥ 3", multi_sumber: "Ada di >1 sumber", lokasi: "Lokasi (60% AXA : 40% CEO)", fasilitas_wajib: "Fasilitas wajib", kelengkapan: "Kelengkapan data" };

// Simple line icons (24x24, stroke=currentColor)
const P = (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
const ICON = {
  km_dalam: P('<path d="M4 12h16v3a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5z"/><path d="M6 12V5a2 2 0 0 1 4 0"/>'),
  ac: P('<path d="M12 2v20M4.9 4.9l14.2 14.2M2 12h20M4.9 19.1 19.1 4.9"/>'),
  wifi: P('<path d="M5 12.5a10 10 0 0 1 14 0M8.5 16a5 5 0 0 1 7 0M2 9a15 15 0 0 1 20 0"/><circle cx="12" cy="19.5" r="1"/>'),
  dapur: P('<path d="M4 11h16v3a6 6 0 0 1-6 6h-4a6 6 0 0 1-6-6z"/><path d="M8 7c0-2 2-2 2-4M14 7c0-2 2-2 2-4"/>'),
  laundry: P('<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4"/><path d="M8 6h.01M11 6h.01"/>'),
  kulkas: P('<rect x="6" y="2" width="12" height="20" rx="2"/><path d="M6 10h12M9 6v1M9 13v2"/>'),
  water_heater: P('<path d="M12 3s5 5.5 5 10a5 5 0 0 1-10 0c0-4.5 5-10 5-10z"/>'),
  listrik: P('<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>'),
  parkir_motor: P('<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M9 17h6l-3-7h4"/>'),
  kasur: P('<path d="M3 18V8M3 14h18v4M21 14v-2a3 3 0 0 0-3-3h-7v5"/>'),
  lemari: P('<rect x="5" y="3" width="14" height="18" rx="1"/><path d="M12 3v18M10 12h.01M14 12h.01"/>'),
  cctv: P('<path d="M3 7l13 4-2 4-11-3zM16 11l3 1-1 4M6 13v6H3"/>'),
  akses_24: P('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
};
const FAC_ORDER = ["km_dalam", "ac", "wifi", "dapur", "laundry", "listrik", "water_heater", "kulkas", "parkir_motor", "cctv", "akses_24", "kasur", "lemari"];

const LS = { get: (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } }, set: (k, v) => localStorage.setItem(k, JSON.stringify(v)) };
const state = {
  cfg: null, center: null, scans: [], selectedScans: new Set(LS.get("scans", [])), items: [], byId: new Map(), shown: [],
  markers: new Map(), cards: new Map(), photoIdx: new Map(), compare: LS.get("compare", []), showMinimal: false,
  scanning: null, hiddenMinimal: 0,
};

/* ============ map ============ */
const map = L.map("map", { zoomControl: false }).setView([-6.245, 106.812], 13);
L.control.zoom({ position: "bottomright" }).addTo(map);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
  maxZoom: 19, attribution: "&copy; OpenStreetMap contributors",
}).addTo(map);
const cluster = L.markerClusterGroup({ maxClusterRadius: 40, disableClusteringAtZoom: 16, showCoverageOnHover: false,
  iconCreateFunction: (c) => L.divIcon({ html: `<div>${c.getChildCount()}</div>`, className: "marker-cluster", iconSize: [40, 40] }) });
map.addLayer(cluster);
let circle = null, centerMarker = null;

const matchColor = (s) => (s >= 80 ? "#0f766e" : s >= 65 ? "#15803d" : s >= 50 ? "#b45309" : "#94a0ad");

function legend() {
  const c = L.control({ position: "bottomleft" });
  c.onAdd = () => {
    const d = L.DomUtil.create("div", "legend");
    d.innerHTML = "<b>Skor cocok</b><br>" + [["#0f766e", "≥ 80"], ["#15803d", "65–79"], ["#b45309", "50–64"], ["#94a0ad", "< 50"]]
      .map(([c, t]) => `<i style="background:${c}"></i>${t}`).join("<br>");
    return d;
  };
  c.addTo(map);
}

function setCenter(lat, lng, radius) {
  state.center = { lat, lng };
  if (radius) $("#radius").value = radius;
  const r = +$("#radius").value;
  $("#radiusVal").textContent = r + " m";
  if (!circle) {
    circle = L.circle([lat, lng], { radius: r, color: "#0f766e", weight: 2, dashArray: "6 6", fillOpacity: 0.05, interactive: false }).addTo(map);
    centerMarker = L.marker([lat, lng], { draggable: true, zIndexOffset: 2500, title: "Titik pusat scan (bisa digeser)",
      icon: L.divIcon({ className: "", html: `<div class="pick-pin"></div>`, iconSize: null }) }).addTo(map);
    centerMarker.on("drag", (e) => { const p = e.target.getLatLng(); circle.setLatLng(p); state.center = { lat: p.lat, lng: p.lng }; });
    centerMarker.on("dragend", () => { const c = state.center; $("#scanHint").textContent = `Pusat ${c.lat.toFixed(4)}, ${c.lng.toFixed(4)}.`; });
  } else { circle.setLatLng([lat, lng]).setRadius(r); centerMarker.setLatLng([lat, lng]); }
  $("#scanBtn").disabled = !!state.scanning;
  $("#scanHint").textContent = `Pusat ${lat.toFixed(4)}, ${lng.toFixed(4)} · titik hijau bisa digeser.`;
}

/* pick mode: only while active does a map click set the scan center; the cursor shows it */
let ghost = null;
function enterPick() {
  closePops();
  state.picking = true;
  $("#mapWrap").classList.add("picking");
  $("#pickHint").hidden = false;
  map.doubleClickZoom.disable();
}
function exitPick(reopen) {
  state.picking = false;
  $("#mapWrap").classList.remove("picking");
  $("#pickHint").hidden = true;
  map.doubleClickZoom.enable();
  if (ghost) { map.removeLayer(ghost); ghost = null; }
  // after the document click handler that closes popovers has run
  if (reopen) setTimeout(() => $("#scanPop").classList.add("open"), 0);
}
$("#pickBtn").addEventListener("click", (e) => { e.stopPropagation(); enterPick(); });
$("#pickCancel").addEventListener("click", (e) => { e.stopPropagation(); exitPick(true); });
map.on("mousemove", (e) => {
  if (!state.picking) return;
  if (!ghost) ghost = L.circle(e.latlng, { radius: +$("#radius").value, color: "#0f766e", weight: 1.5, dashArray: "4 6", fillOpacity: 0.04, interactive: false }).addTo(map);
  else ghost.setLatLng(e.latlng);
});
map.on("mouseout", () => { if (ghost) { map.removeLayer(ghost); ghost = null; } });
map.on("click", (e) => {
  if (!state.picking) return;
  $("#preset").value = "";
  setCenter(e.latlng.lat, e.latlng.lng);
  exitPick(true);
  toast("Titik scan ditetapkan · tekan “Scan lokasi ini”");
});

/* ============ popovers ============ */
function closePops(except) { $$(".pop.open").forEach((p) => p !== except && p.classList.remove("open")); }
$$("[data-pop]").forEach((b) => b.addEventListener("click", (e) => {
  e.stopPropagation();
  const p = document.getElementById(b.dataset.pop);
  closePops(p);
  p.classList.toggle("open");
}));
$$(".pop").forEach((p) => p.addEventListener("click", (e) => e.stopPropagation()));
document.addEventListener("click", () => closePops());

/* ============ config & scans ============ */
async function loadConfig() {
  state.cfg = await (await fetch("/api/config")).json();
  state.cfg.presets.forEach((p, i) => $("#preset").insertAdjacentHTML("beforeend", `<option value="${i}">${esc(p.name)}</option>`));
  for (const o of state.cfg.offices) {
    L.marker([o.lat, o.lng], { icon: L.divIcon({ className: "", html: `<div class="office">${esc(o.name)}</div>`, iconSize: null }), zIndexOffset: 2000 })
      .bindTooltip(esc(o.address)).addTo(map);
  }
  const b = state.cfg.balanced_point;
  L.marker([b.lat, b.lng], { icon: L.divIcon({ className: "", html: `<div class="balanced">⚖ ${esc(b.name)}</div>`, iconSize: null }), zIndexOffset: 1900 })
    .bindTooltip(`Titik seimbang 60:40<br>AXA ${b.axa} mnt · CEO ${b.ceo} mnt`).addTo(map);
  const transit = L.geoJSON(state.cfg.transit, {
    style: (f) => ({ color: f.properties.color, weight: 4, opacity: 0.55 }),
    pointToLayer: (f, ll) => L.circleMarker(ll, { radius: 4, color: f.properties.color, fillColor: "#fff", fillOpacity: 1, weight: 2 }).bindTooltip(esc(f.properties.name)),
  }).addTo(map);
  L.control.layers(null, { "Jalur MRT / LRT": transit }, { position: "topright" }).addTo(map);
  legend();

  const req = new Set(LS.get("required", state.cfg.scoring.default_required));
  for (const key of FAC_ORDER.slice(0, 8)) {
    const lab = esc(state.cfg.facilities[key]);
    $("#facMust").insertAdjacentHTML("beforeend", `<label><input type="checkbox" value="${key}"> ${lab}</label>`);
    $("#facReq").insertAdjacentHTML("beforeend", `<label><input type="checkbox" value="${key}" ${req.has(key) ? "checked" : ""}> ${lab}</label>`);
  }
  bindFilters();
  refreshShortlistCount();
  await loadScans();
  if (state.selectedScans.size) { loadItems(true); render(); }
}

async function loadScans() {
  const all = await (await fetch("/api/scans")).json();
  state.scans = all.filter((s) => s.status === "done" || s.status === "running");
  for (const id of [...state.selectedScans]) if (!state.scans.some((s) => s.id === id)) state.selectedScans.delete(id);
  $("#scanList").innerHTML = state.scans.length ? state.scans.map((s) => `<label><input type="checkbox" value="${s.id}" ${state.selectedScans.has(s.id) ? "checked" : ""}>
     <span><b>#${s.id}</b> · radius ${s.radius_m} m · ${new Date(s.created_at * 1000).toLocaleString("id-ID", { dateStyle: "medium", timeStyle: "short" })}
     ${s.status === "running" ? " · <i>berjalan</i>" : ""}<br><span class="hint">${s.lat.toFixed(4)}, ${s.lng.toFixed(4)}</span></span></label>`).join("")
    : `<p class="hint">Belum ada scan.</p>`;
  $$("#scanList input").forEach((cb) => cb.addEventListener("change", () => {
    cb.checked ? state.selectedScans.add(+cb.value) : state.selectedScans.delete(+cb.value);
    LS.set("scans", [...state.selectedScans]);
    // drop the old list right away so the new selection is not confused with it
    state.items = []; state.byId.clear();
    loadItems(true);
    render();
  }));
}

$("#radius").addEventListener("input", () => { $("#radiusVal").textContent = $("#radius").value + " m"; circle && circle.setRadius(+$("#radius").value); });
$("#preset").addEventListener("change", () => {
  const p = state.cfg.presets[+$("#preset").value];
  if (!p) return;
  setCenter(p.lat, p.lng, p.radius_m);
  map.fitBounds(circle.getBounds(), { padding: [40, 40] });
});

$("#scanBtn").addEventListener("click", async () => {
  const sources = $$("#srcChecks input:checked").map((i) => i.value);
  if (!sources.length) return toast("Pilih minimal satu sumber");
  const body = { lat: state.center.lat, lng: state.center.lng, radius_m: +$("#radius").value, price_min: +$("#scanMin").value, price_max: +$("#scanMax").value, sources };
  const r = await fetch("/api/scan", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!r.ok) return toast("Gagal memulai scan");
  const { scan_id } = await r.json();
  closePops();
  state.scanning = scan_id;
  // a new scan replaces what is shown, so its results are not mixed with older scans
  state.selectedScans = new Set([scan_id]);
  $("#chipShort").classList.remove("on");
  LS.set("scans", [scan_id]);
  state.items = []; state.byId.clear();
  $("#scanBtn").disabled = true;
  showSkeleton();
  render();
  await loadScans();
  pollScan(scan_id, 0);
});

async function pollScan(id, tick) {
  const s = await (await fetch(`/api/scan/${id}`)).json();
  const srcs = Object.entries(s.progress.sources || {});
  const done = srcs.filter(([, v]) => ["selesai", "gagal", "diblokir"].includes(v.status)).length;
  const last = (s.progress.log || []).slice(-1)[0] || "";
  const m = last.match(/(\d+)\/(\d+)/);
  let frac = srcs.length ? done / srcs.length : 0;
  if (m && done < srcs.length) frac += (m[1] / m[2]) / srcs.length;
  $("#scanBanner").hidden = false;
  $("#bannerTitle").textContent = s.status === "done" ? "Scan selesai" : s.status === "error" ? "Scan gagal" : "Sedang scan… hasil muncul bertahap";
  $("#bannerSrc").innerHTML = srcs.map(([k, v]) => {
    const cls = v.status === "selesai" ? "ok" : ["gagal", "diblokir"].includes(v.status) ? "err" : v.status === "berjalan" ? "run" : "";
    const mark = v.status === "selesai" ? `✓ ${v.count}` : v.status === "berjalan" ? (m ? `${m[1]}/${m[2]}` : "…") : v.status;
    return `<span class="${cls}" title="${esc(v.error || "")}">${SRC[k]} ${mark}</span>`;
  }).join(" · ");
  const bar = $("#bannerBar");
  bar.classList.toggle("indet", frac === 0 && s.status === "running");
  bar.style.width = s.status === "done" ? "100%" : Math.max(5, frac * 100) + "%";
  if (tick % 2 === 0 || s.status !== "running") await loadItems(tick === 0 && !state.items.length);
  if (s.status === "running" || s.status === "queued") return setTimeout(() => pollScan(id, tick + 1), 2000);
  state.scanning = null;
  $("#scanBtn").disabled = !state.center;
  await loadScans();
  await loadItems(true);
  toast(s.status === "done" ? `Scan selesai · ${state.items.length} kos` : "Scan gagal: " + (s.error || ""));
  setTimeout(() => ($("#scanBanner").hidden = true), 6000);
}

/* ============ data & scoring ============ */
let loadSeq = 0, loadingN = 0;
function setLoading(on, label) {
  loadingN = Math.max(0, loadingN + (on ? 1 : -1));
  const busy = loadingN > 0;
  $("#listLoading").hidden = !busy;
  if (label) $("#listLoading span").textContent = label;
  $("#results").classList.toggle("loading", busy && !state.scanning);
}
async function loadItems(fit) {
  const ids = [...state.selectedScans], sl = slMode();
  if (!ids.length && !sl) { state.items = []; state.byId.clear(); render(); return; }
  const seq = ++loadSeq;
  // background polls during a scan that already shows results stay quiet (the scan banner covers them)
  const show = !state.scanning || !state.items.length;
  if (show) setLoading(true, sl ? "Memuat shortlist dari semua area…" : state.scanning ? "Menunggu hasil pertama scan…" : `Memuat data scan #${ids.join(", #")}…`);
  let items;
  try { items = await (await fetch(`/api/kos?scan_ids=${ids.join(",")}${sl ? "&shortlist=1" : ""}`)).json(); }
  catch { toast("Gagal memuat data"); return; }
  finally { if (show) setLoading(false); }
  if (seq !== loadSeq) return; // a newer request (other scan selection) superseded this one
  state.items = items;
  state.byId = new Map(items.map((k) => [k.id, k]));
  rescore();
  render(fit);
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
function bindFilters() {
  const onChange = debounce(() => { updateChips(); render(); }, 150);
  ["#genderChecks", "#facMust"].forEach((s) => $(s).addEventListener("change", onChange));
  $("#facReq").addEventListener("change", () => { LS.set("required", $$("#facReq input:checked").map((i) => i.value)); rescore(); onChange(); });
  ["#fMin", "#fMax", "#fNoPrice", "#sort"].forEach((s) => $(s).addEventListener("change", onChange));
  for (const [id, out, unit] of [["#fAxa", "#axaVal", " mnt"], ["#fCeo", "#ceoVal", " mnt"], ["#fPalma", "#palmaVal", " mnt"],["#fBlend", "#blendVal", " mnt"], ["#fData", "#dataVal", ""]]) {
    const upd = () => ($(out).textContent = $(id).value + unit);
    upd();
    $(id).addEventListener("input", () => { upd(); onChange(); });
  }
  $("#chipShort").addEventListener("click", () => {
    $("#chipShort").classList.toggle("on");
    state.items = []; state.byId.clear();
    loadItems(true);
    render();
  });
  $("#showMinimal").addEventListener("click", () => { state.showMinimal = !state.showMinimal; render(); });
  updateChips();
}

function updateChips() {
  const g = $$("#genderChecks input:checked").map((i) => i.value);
  const isDefault = g.join() === "putra,campur,unknown";
  $("#chipTipe").classList.toggle("on", !isDefault);
  $("#chipTipe").textContent = isDefault ? "Tipe" : g.map((x) => (x === "unknown" ? "Belum jelas" : GENDER[x])).join(", ") || "Tipe: –";
  $("#chipHarga").classList.add("on");
  $("#chipHarga").textContent = `${jt(+$("#fMin").value)}–${jt(+$("#fMax").value)}`;
  const must = $$("#facMust input:checked").length;
  $("#chipFas").classList.toggle("on", must > 0);
  $("#chipFas").textContent = must ? `Fasilitas · ${must}` : "Fasilitas";
  const t = +$("#fAxa").value < 90 || +$("#fCeo").value < 120 || +$("#fPalma").value < 90 || +$("#fBlend").value < 90;
  $("#chipWaktu").classList.toggle("on", t);
  $("#chipData").classList.toggle("on", +$("#fData").value > 0);
  $("#chipData").textContent = `Data ≥ ${$("#fData").value}`;
}

const slMode = () => $("#chipShort").classList.contains("on");
function passes(k, ignoreData) {
  // shortlist view shows every saved kos, from any scan, regardless of the other filters
  if (slMode()) return !!(k.shortlist && k.shortlist.status);
  const g = $$("#genderChecks input:checked").map((i) => i.value);
  if (!g.includes(k.gender)) return false;
  if (k.price == null) { if (!$("#fNoPrice").checked) return false; }
  else if (k.price < +$("#fMin").value || k.price > +$("#fMax").value) return false;
  for (const f of $$("#facMust input:checked").map((i) => i.value)) if (!k.facilities.includes(f)) return false;
  const t = k.travel.offices;
  if (t.axa.minutes > +$("#fAxa").value || t.ceo.minutes > +$("#fCeo").value || t.palma.minutes > +$("#fPalma").value ||k.match.blended_minutes > +$("#fBlend").value) return false;
  if ($("#chipShort").classList.contains("on") && !(k.shortlist && k.shortlist.status)) return false;
  if (!ignoreData && k.completeness.score < +$("#fData").value) return false;
  return true;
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
function showSkeleton() {
  $("#empty").hidden = true;
  $("#grid").innerHTML = Array.from({ length: 6 }, () => `<div class="skeleton"></div>`).join("");
  state.cards.clear();
}

function render(fit) {
  if (!state.cfg) return;
  const base = state.items.filter((k) => passes(k, true));
  const thr = +$("#fData").value;
  const sl = slMode();
  const minimal = sl ? [] : base.filter((k) => k.completeness.score < thr);
  state.hiddenMinimal = minimal.length;
  state.shown = (state.showMinimal || sl ? base : base.filter((k) => k.completeness.score >= thr)).sort(SORTS[$("#sort").value]);

  $("#resultTitle").textContent = sl ? `♥ ${state.shown.length} kos di shortlist · semua area`
    : state.items.length ? `${state.shown.length} kos` + (state.selectedScans.size > 1 ? ` · ${state.selectedScans.size} scan` : "") : (state.scanning ? "Menunggu hasil pertama…" : "Belum ada data");
  const sm = $("#showMinimal");
  sm.hidden = !minimal.length;
  sm.textContent = state.showMinimal ? `Sembunyikan ${minimal.length} kos data minim` : `+ ${minimal.length} kos data minim disembunyikan · tampilkan`;
  const waiting = !state.items.length && (state.scanning || loadingN > 0);
  if (waiting) $("#resultTitle").textContent = state.scanning ? `Scan #${state.scanning} berjalan · menunggu hasil pertama…` : "Memuat…";
  $("#empty").hidden = state.items.length > 0 || waiting || sl;
  if (waiting) { if (!$("#grid .skeleton")) showSkeleton(); }
  else if ((state.items.length || sl) && !state.shown.length) {
    $("#grid").innerHTML = sl
      ? `<div class="empty" style="grid-column:1/-1"><h3>Shortlist masih kosong</h3><p>Tekan ♡ di kartu kos untuk menyimpannya. Shortlist tetap ada walau kamu pindah area scan.</p></div>`
      : `<div class="empty" style="grid-column:1/-1"><h3>Tidak ada kos yang cocok</h3><p>Longgarkan filter harga, waktu, atau skor data.</p></div>`;
    state.cards.clear();
  } else renderCards();
  renderMarkers();
  if (fit && state.shown.length) map.fitBounds(L.latLngBounds(state.shown.map((k) => [k.lat, k.lng])), { padding: [40, 40], maxZoom: 16 });
  renderTray();
}

function sig(k) { return [k.match.score, k.completeness.score, k.shortlist && k.shortlist.status, state.compare.includes(k.id), k.photos.length, k.price].join("|"); }

function renderCards() {
  const grid = $("#grid");
  if (grid.querySelector(".skeleton, .empty")) grid.innerHTML = "";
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
}

function cardHTML(k) {
  const t = k.travel.offices;
  const idx = state.photoIdx.get(k.id) || 0;
  const ph = k.photos.length
    ? `<img loading="lazy" referrerpolicy="no-referrer" src="${esc(k.photos[idx])}" alt="">` +
      (k.photos.length > 1 ? `<button class="nav l" data-nav="-1" aria-label="Foto sebelumnya">‹</button><button class="nav r" data-nav="1" aria-label="Foto berikutnya">›</button>
        <div class="dots">${k.photos.slice(0, 6).map((_, j) => `<i class="${j === Math.min(idx, 5) ? "on" : ""}"></i>`).join("")}</div>` : "")
    : `<div class="noimg">Tidak ada foto</div>`;
  const sl = k.shortlist && k.shortlist.status;
  const facs = FAC_ORDER.filter((f) => k.facilities.includes(f)).slice(0, 3)
    .map((f) => `<span class="fi" title="${esc(state.cfg.facilities[f])}">${ICON[f] || ""}${esc(shortFac(f))}</span>`).join("");
  return `<div class="ph">${ph}
      <span class="badge-match" title="Skor cocok"><i style="background:${matchColor(k.match.score)}"></i>Cocok ${k.match.score}</span>
      <button class="heart ${sl ? "on" : ""}" data-heart title="Simpan ke shortlist">${sl ? "♥" : "♡"}</button>
      <label class="cmp" data-cmp-wrap><input type="checkbox" data-cmp ${state.compare.includes(k.id) ? "checked" : ""}> Bandingkan</label>
    </div>
    <div class="body">
      <div class="row1"><span class="price">${k.price ? rp(k.price) : "Harga ?"}<small>${k.price ? " /bln" : ""}</small></span>
        <span class="rating">${k.rating ? `★ <b>${k.rating}</b> (${k.reviews})` : ""}</span></div>
      <div class="name" title="${esc(k.name)}">${esc(k.name)}</div>
      <div class="times"><span class="time">AXA <b>${t.axa.minutes}</b> mnt</span><span class="time">CEO <b>${t.ceo.minutes}</b> mnt</span>${t.palma ? `<span class="time" title="Menara Palma">Palma <b>${t.palma.minutes}</b> mnt</span>` : ""}
        <span class="time" title="${esc(k.travel.nearest_station.name)}">🚉 ${k.travel.nearest_station.meters} m</span></div>
      <div class="meta"><div class="facs">${facs}</div>
        <span><span class="tag ${k.gender}">${GENDER[k.gender].replace("Tipe belum jelas", "?")}</span> <span class="tag data" title="Skor kelengkapan data">Data ${k.completeness.score}</span></span></div>
    </div>`;
}
const shortFac = (f) => ({ km_dalam: "KM dalam", water_heater: "Air panas", parkir_motor: "Parkir", listrik: "Listrik" }[f] || state.cfg.facilities[f]);

function bindCard(el, k) {
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-nav],[data-heart],[data-cmp-wrap]")) return;
    if (e.target.tagName === "IMG" && k.photos.length) return openLightbox(k.photos, state.photoIdx.get(k.id) || 0);
    openDetail(k.id);
  });
  el.addEventListener("mouseenter", () => hlMarker(k.id, true));
  el.addEventListener("mouseleave", () => hlMarker(k.id, false));
  $$("[data-nav]", el).forEach((b) => b.addEventListener("click", () => {
    const n = (((state.photoIdx.get(k.id) || 0) + +b.dataset.nav) % k.photos.length + k.photos.length) % k.photos.length;
    state.photoIdx.set(k.id, n);
    $(".ph img", el).src = k.photos[n];
    $$(".dots i", el).forEach((d, j) => d.classList.toggle("on", j === Math.min(n, 5)));
  }));
  $("[data-heart]", el).addEventListener("click", () => {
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
    const s = sig(k);
    let m = state.markers.get(k.id);
    if (m && m._sig === s) continue;
    if (m) toRemove.push(m);
    m = L.marker([k.lat, k.lng], { icon: markerIcon(k), title: k.name, riseOnHover: true });
    m._sig = s;
    m.on("click", () => { flashCard(k.id); openDetail(k.id); });
    m.bindTooltip(`<b>${esc(k.name)}</b><br>${k.price ? rp(k.price) : "harga ?"} · Cocok ${k.match.score}`, { direction: "top", offset: [0, -12] });
    state.markers.set(k.id, m);
    toAdd.push(m);
  }
  if (toRemove.length) cluster.removeLayers(toRemove);
  if (toAdd.length) cluster.addLayers(toAdd);
}
function markerIcon(k) {
  const sl = k.shortlist && k.shortlist.status ? " sl" : "";
  return L.divIcon({ className: "", iconSize: null, html: `<div class="mk${sl}" style="background:${matchColor(k.match.score)}">${k.price ? jt(k.price) : "?"}</div>` });
}
function hlMarker(id, on) {
  const m = state.markers.get(id);
  const el = m && m.getElement && m.getElement();
  if (el) { const d = el.querySelector(".mk"); d && d.classList.toggle("hl", on); m.setZIndexOffset(on ? 3000 : 0); }
}
function flashCard(id) {
  const el = state.cards.get(id);
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("flash");
  setTimeout(() => el.classList.remove("flash"), 1600);
}

/* ============ shortlist ============ */
async function saveShortlist(k, status, note) {
  await fetch("/api/shortlist", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kos_id: k.id, status, note }) });
  k.shortlist = status || note ? { status, note } : null;
  toast(status ? "Disimpan ke shortlist" : "Dihapus dari shortlist");
  render();
  refreshShortlistCount();
}
async function refreshShortlistCount() {
  const n = (await (await fetch("/api/shortlist")).json()).length;
  $("#chipShort").textContent = n ? `♡ Shortlist · ${n}` : "♡ Shortlist";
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
  const t = k.travel.offices, sc = state.cfg.scoring, wa = waLink(k.phone), sl = k.shortlist || {};
  const n = k.photos.length;
  const gal = n ? `<div class="gal n${Math.min(n, 4) < 4 ? Math.min(n, 3) : ""}">` + k.photos.slice(0, 5).map((u, i) =>
      i === 4 && n > 5 ? `<div class="more" data-i="4"><img referrerpolicy="no-referrer" src="${esc(u)}" data-i="4"><span>+${n - 4} foto</span></div>`
        : `<img referrerpolicy="no-referrer" src="${esc(u)}" data-i="${i}" alt="">`).join("") + `</div>`
    : `<div class="gal-empty">Tidak ada foto dari sumber mana pun.</div>`;
  const trip = (o, label) => `<dt>${label}</dt><dd><b>${o.minutes} mnt</b> tercepat
      ${o.transit ? `<div class="opt">🚇 ${o.transit.minutes} mnt · ${esc(o.transit.route)}</div>` : ""}
      ${o.direct ? `<div class="opt">🛵 ${o.direct.minutes} mnt · ${esc(o.direct.route)}</div>` : ""}</dd>`;
  const facs = FAC_ORDER.slice(0, 10).map((f) => `<div class="${k.facilities.includes(f) ? "" : "no"}">${ICON[f] || ""}${esc(state.cfg.facilities[f])}</div>`).join("");
  $("#detailBody").innerHTML = `
    <h2>${esc(k.name)}</h2>
    <div class="facs" style="gap:6px"><span class="tag ${k.gender}">${GENDER[k.gender]}</span>
      ${k.rating ? `<span class="tag">★ ${k.rating} · ${k.reviews} ulasan</span>` : ""}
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
            <span class="hint">${SRC[m.source]} · ${GENDER[m.gender] || m.gender}${m.price ? ` · ${rp(m.price)} ${esc(m.price_note || "")}` : ""}${m.room_size ? ` · kamar ${esc(m.room_size)} m` : ""}</span>
            ${m.description ? `<div class="desc" style="margin-top:6px">${esc(m.description)}</div>` : ""}
            ${m.url ? `<div style="margin-top:6px"><a target="_blank" rel="noopener" href="${esc(m.url)}">Buka di ${SRC[m.source]} ↗</a></div>` : ""}</div>`).join("")}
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
        <textarea id="slNote" rows="3" placeholder="Catatan: hasil chat, jadwal survei, minus…">${esc(sl.note || "")}</textarea>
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
  $("#slSave").addEventListener("click", async () => { await saveShortlist(k, $("#slStatus").value || null, $("#slNote").value); $("#slSave").textContent = "Tersimpan ✓"; });
  $("#dCmp").addEventListener("change", (e) => toggleCompare(k.id, e.target.checked, e.target));
  openModal("#detailModal");
  hlMarker(id, true);
}

function openModal(sel) { $(sel).hidden = false; document.body.style.overflow = "hidden"; }
function closeModal(el) { el.hidden = true; document.body.style.overflow = ""; $$(".mk.hl").forEach((d) => d.classList.remove("hl")); }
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
    return `<tr><th>${label}</th>${vals.map((v, i) => `<td class="${isBest(v) ? "best" : ""}">${fmt(v, ks[i])}</td>`).join("")}</tr>`;
  };
  const yes = (b) => (b ? `<span class="yes">✓</span>` : `<span class="no">–</span>`);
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
  html += row("Rating", ks.map((k) => k.rating ?? null), (v, k) => (v ? `★ ${v} (${k.reviews})` : "–"), "max");
  for (const f of FAC_ORDER.slice(0, 8)) html += row(esc(state.cfg.facilities[f]), ks.map((k) => k.facilities.includes(f)), yes);
  html += row("Kontak", ks.map((k) => k.phone), (v) => (v ? `<a href="${waLink(v) || "tel:" + esc(v)}" target="_blank" rel="noopener">${esc(v)}</a>` : "–"));
  html += row("Sumber", ks.map((k) => k.members), (ms) => ms.map((m) => m.url ? `<a target="_blank" rel="noopener" href="${esc(m.url)}">${SRC[m.source]} ↗</a>` : SRC[m.source]).join("<br>"));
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
  if (state.picking && e.key === "Escape") return exitPick(true);
  if (!$("#lightbox").hidden) {
    if (e.key === "Escape") $("#lightbox").hidden = true;
    else if (e.key === "ArrowLeft") lbShow(lb.i - 1);
    else if (e.key === "ArrowRight") lbShow(lb.i + 1);
    else if (e.key === "+" || e.key === "=") lbZoomAt(1.4);
    else if (e.key === "-") lbZoomAt(1 / 1.4);
    return;
  }
  if (e.key === "Escape") { const m = $$(".modal").find((x) => !x.hidden); if (m) closeModal(m); else closePops(); }
});

/* ============ export & toast ============ */
$("#exportBtn").addEventListener("click", async () => {
  if (!state.shown.length) return toast("Tidak ada data untuk diekspor");
  const r = await fetch("/api/export", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids: state.shown.map((k) => k.id), scan_ids: [...state.selectedScans] }) });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(await r.blob());
  a.download = `kos-map-${new Date().toISOString().slice(0, 10)}.xlsx`;
  a.click();
  toast(`${state.shown.length} kos diekspor`);
});
let toastT;
function toast(msg) { const t = $("#toast"); t.textContent = msg; t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => (t.hidden = true), 2200); }

loadConfig();
