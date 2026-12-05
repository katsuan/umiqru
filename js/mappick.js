// うみくる：地図から場所を選ぶ窓（押した所・動かしたピンの緯度経度で見る。名前もつけられる。寄ると潮の地点の丸：潮汐表の港・気象庁の潮位表）
// 地図は国土地理院のタイル（標準・写真）を Leaflet で。Leaflet は窓を初めて開いたときだけ読む
// 読まれるところ：app.js（検索欄の横の地図のボタン）
import { NAMES } from "./names.js?v=202612051539";
import { closeDialog, icon, openDialog } from "./format.js?v=202612051539";
import { loadPorts } from "./place.js?v=202612051539";

const LEAFLET = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/";
const TILES = {
  std: { label: "地図", url: "https://cyberjapandata.gsi.go.jp/xyz/std/{z}/{x}/{y}.png", max: 18 },
  photo: { label: "写真", url: "https://cyberjapandata.gsi.go.jp/xyz/seamlessphoto/{z}/{x}/{y}.jpg", max: 18 },
};
const JAPAN = { lat: 35.0, lon: 136.0, zoom: 5 };
const PORT_ZOOM = 9; // 港のピン（潮汐表のある港）は、この大きさより寄ったときだけ出す（日本全体だと多すぎる）
const round = v => +v.toFixed(4);

let leafletP = null;
function loadLeaflet() {
  return leafletP ??= new Promise((ok, ng) => {
    const css = document.createElement("link");
    css.rel = "stylesheet"; css.href = `${LEAFLET}leaflet.min.css`;
    document.head.append(css);
    const js = document.createElement("script");
    js.src = `${LEAFLET}leaflet.min.js`;
    js.onload = () => ok(window.L);
    js.onerror = () => { leafletP = null; ng(new Error("地図を読みこめませんでした")); };
    document.head.append(js);
  });
}

let map = null, pin = null, layers = {}, onPick = null, picked = null, ports = null;
const $ = id => document.getElementById(id);

function show(ll) {
  picked = { lat: round(ll.lat), lon: round(((ll.lng + 540) % 360) - 180) };
  $("map-ll").textContent = `${picked.lat}, ${picked.lon}`;
  $("map-go").disabled = false;
  $("map-copy").disabled = false;
}
function place(L, ll) {
  if (pin) pin.setLatLng(ll);
  else {
    pin = L.marker(ll, { draggable: true, keyboard: false }).addTo(map);
    pin.on("dragend", () => show(pin.getLatLng()));
  }
  show(ll);
}
function setLayer(key) {
  Object.entries(layers).forEach(([k, l]) => { if (k === key) l.addTo(map); else l.remove(); });
  document.querySelectorAll("#map-layer [data-layer]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.layer === key)));
}

// 潮の地点の丸：潮汐表（tide736）の港（data/ports.json）と、気象庁の潮位表の地点（data/jma-stations.json。くらぶボットの釣りが使う）。
// 1.5km 以内の両方は1つにまとめ、どちらの地点かは色と字でわかるように（青のふち：潮汐表・紫のふち：気象庁・青のふちで中が紫：両方）。
// 押すと、その地点の位置と名前（潮汐表の港があればその名前）を選ぶ。寄ったときだけ出す
const MARK = { tide: "#0e6e9e", jma: "#6250d6", sameKm: 1.5 };
const km = (a, b) => {
  const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};
const loadJma = () => fetch("data/jma-stations.json").then(r => (r.ok ? r.json() : { stations: [] }))
  .then(j => (j.stations || []).map(([code, name, lat, lon]) => ({ code, name, lat, lon }))).catch(() => []);
function addPorts(L) {
  Promise.all([loadPorts().catch(() => []), loadJma()]).then(([tides, jmas]) => {
    const used = new Set();
    const spots = tides.map(p => {
      const j = jmas.find((s, i) => !used.has(i) && km(p, s) <= MARK.sameKm);
      if (j) used.add(jmas.indexOf(j));
      return { lat: p.lat, lon: p.lon, name: p.name, tide: p.name, jma: j?.name || "" };
    }).concat(jmas.filter((_, i) => !used.has(i)).map(s => ({ lat: s.lat, lon: s.lon, name: s.name, tide: "", jma: s.name })));
    const canvas = L.canvas({ padding: 0.3, tolerance: 10 }); // 指でも押せるように、まわり10pxまで
    const label = s => [s.tide && `${NAMES.tideTable}：${s.tide}`, s.jma && `${NAMES.jma}：${s.jma}`].filter(Boolean).join("／");
    ports = L.layerGroup(spots.map(s => L.circleMarker([s.lat, s.lon], {
      renderer: canvas, radius: 8, weight: 3, color: s.tide ? MARK.tide : MARK.jma, fillColor: s.tide && s.jma ? MARK.jma : "#ffffff", fillOpacity: 1,
    })
      .bindTooltip(label(s), { direction: "top", offset: [0, -6] })
      .on("click", ev => {
        L.DomEvent.stopPropagation(ev);
        place(L, ev.latlng);
        $("map-name").value = s.name;
        $("map-note").textContent = label(s);
      })));
    const toggle = () => { if (map.getZoom() >= PORT_ZOOM) ports.addTo(map); else ports.remove(); };
    map.on("zoomend", toggle);
    toggle();
  }).catch(() => {});
}

// 開く。from … いま見ている場所（なければ日本全体）。pick({lat, lon, name}) … 「ここを見る」で呼ぶ
export async function openMapPick(from, pick) {
  onPick = pick;
  const dlg = $("map-pick");
  openDialog(dlg);
  $("map-name").value = "";
  $("map-note").textContent = "地図を読みこみ中…";
  let L;
  try { L = await loadLeaflet(); }
  catch (e) { $("map-note").textContent = e.message; return; }
  $("map-note").textContent = "地図を押すか、ピンを動かして場所を決めます。寄ると、潮の地点が丸で出ます（押すとその地点）。写真にすると磯や岩も見えます。";
  if (!map) {
    map = L.map("map-box", { zoomControl: true, attributionControl: true });
    map.attributionControl.setPrefix(false);
    const attr = `<a href="https://maps.gsi.go.jp/development/ichiran.html" target="_blank" rel="noopener">${NAMES.gsi}</a>`;
    layers = Object.fromEntries(Object.entries(TILES).map(([k, t]) => [k, L.tileLayer(t.url, { maxZoom: t.max, attribution: attr })]));
    setLayer("std");
    map.on("click", ev => place(L, ev.latlng));
    addPorts(L);
  }
  if (from) { map.setView([from.lat, from.lon], 13); place(L, { lat: from.lat, lng: from.lon }); }
  else if (!pin) map.setView([JAPAN.lat, JAPAN.lon], JAPAN.zoom);
  // 窓が開いてから大きさを測りなおす（開く前は 0 のことがある）
  requestAnimationFrame(() => map.invalidateSize());
}

const close = () => closeDialog($("map-pick"));

// 窓の中身（index.html の #map-pick に入れる）と、ボタンの動き
export function initMapPick(copy) {
  const dlg = $("map-pick");
  dlg.innerHTML = `<div class="viewer-in map-in">
    <div class="viewer-bar">
      <strong>地図で選ぶ</strong>
      <button type="button" class="ls-icon-button" data-map-close aria-label="閉じる">${icon("close")}</button>
    </div>
    <div class="map-tools">
      <div class="ls-chips" id="map-layer" role="group" aria-label="地図の種類">
        ${Object.entries(TILES).map(([k, t]) => `<button type="button" class="ls-chip" data-layer="${k}" aria-pressed="${k === "std"}">${t.label}</button>`).join("")}
      </div>
      <button type="button" class="ls-chip" id="map-here">${icon("place")}現在地</button>
    </div>
    <div id="map-box" class="map-box"></div>
    <p class="map-legend small"><span class="key"><span class="dot is-tide"></span>${NAMES.tideTable}（${NAMES.tide736}）の港</span><span class="key"><span class="dot is-jma"></span>${NAMES.jma}の潮位表</span><span class="key"><span class="dot is-both"></span>両方</span></p>
    <p class="muted small" id="map-note"></p>
    <p class="map-ll"><span class="sub small">緯度, 経度</span> <strong id="map-ll">—</strong></p>
    <label class="map-name"><span class="sub small">名前（なくてもよい。磯の名前など）</span>
      <input type="text" class="ls-input" id="map-name" maxlength="30" placeholder="例：グンカン" enterkeyhint="go"></label>
    <div class="ls-grid-2">
      <button type="button" class="ls-button" id="map-copy" disabled>${icon("copy")}コピー</button>
      <button type="button" class="ls-button is-primary" id="map-go" disabled>ここを見る</button>
    </div>
  </div>`;
  const named = () => {
    const name = $("map-name").value.trim().replace(/[=,]/g, "");
    return name ? `${picked.lat},${picked.lon}=${name}` : `${picked.lat},${picked.lon}`;
  };
  dlg.addEventListener("click", ev => {
    if (ev.target === dlg || ev.target.closest("[data-map-close]")) { close(); return; }
    const l = ev.target.closest("[data-layer]");
    if (l && map) setLayer(l.dataset.layer);
  });
  // 現在地：今いる場所に寄せてピンを置く（そこから動かしたり、近くの潮の地点の丸を押したりできる）
  $("map-here").addEventListener("click", () => {
    const note = $("map-note");
    if (!navigator.geolocation) { note.textContent = "この端末では今いる場所を使えません"; return; }
    if (!map || !window.L) return;
    note.textContent = "今いる場所をたしかめています…";
    navigator.geolocation.getCurrentPosition(pos => {
      const ll = { lat: pos.coords.latitude, lng: pos.coords.longitude };
      map.setView([ll.lat, ll.lng], Math.max(map.getZoom(), 14));
      place(window.L, ll);
      $("map-name").value = "";
      note.textContent = "今いる場所にピンを置きました（少しずれることがあります。ピンは動かせます）。";
    }, () => { note.textContent = "今いる場所を使えませんでした（位置情報の許可を確かめてください）"; },
    { maximumAge: 10 * 60 * 1000, timeout: 15000, enableHighAccuracy: true });
  });
  $("map-copy").addEventListener("click", ev => { if (picked) copy(named, ev.currentTarget); });
  const go = () => { if (!picked) return; const q = named(); close(); onPick?.(q); };
  $("map-go").addEventListener("click", go);
  $("map-name").addEventListener("keydown", ev => { if (ev.key === "Enter") { ev.preventDefault(); go(); } });
}
