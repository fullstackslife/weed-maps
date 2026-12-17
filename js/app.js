import { CITY, SHOPS } from "./data.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const state = {
  query: "",
  filters: new Set(),
  sort: "nearest",
  selected: location.hash.replace("#", ""),
  origin: { ...CITY.center },
  originLabel: CITY.label,
  located: false,
  refit: true,
  lastFlown: undefined,
};

const $ = (id) => document.getElementById(id);

const chips = [
  ["open", "Open now"],
  ["delivery", "Delivery"],
  ["pickup", "Pickup"],
  ["rec", "Recreational"],
  ["med", "Medical"],
  ["deal", "Deals"],
  ["flower", "Flower"],
  ["edibles", "Edibles"],
  ["vapes", "Vapes"],
  ["concentrates", "Concentrates"],
  ["pre-rolls", "Pre-rolls"],
];

function denverNow(date = new Date()) {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", {
      timeZone: CITY.timezone,
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .formatToParts(date)
      .map((part) => [part.type, part.value])
  );
  return {
    day: parts.weekday,
    mins: Number(parts.hour) * 60 + Number(parts.minute),
  };
}

function spanFor(shop, day) {
  return shop.hours[day] || null;
}

function isOpen(shop, now = denverNow()) {
  const index = DAYS.indexOf(now.day);
  const yesterday = DAYS[(index + 6) % 7];
  const previous = spanFor(shop, yesterday);
  if (previous && previous[1] <= previous[0] && now.mins < previous[1]) return true;
  const today = spanFor(shop, now.day);
  if (!today) return false;
  if (today[1] > today[0]) return now.mins >= today[0] && now.mins < today[1];
  return now.mins >= today[0];
}

function formatTime(mins) {
  const hour = Math.floor(mins / 60) % 24;
  const minute = mins % 60;
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return minute ? `${hour12}:${String(minute).padStart(2, "0")} ${suffix}` : `${hour12} ${suffix}`;
}

function closeLabel(shop, now) {
  const index = DAYS.indexOf(now.day);
  const yesterday = DAYS[(index + 6) % 7];
  const previous = spanFor(shop, yesterday);
  if (previous && previous[1] <= previous[0] && now.mins < previous[1]) {
    return `Closes ${formatTime(previous[1])}`;
  }
  const today = spanFor(shop, now.day);
  return today ? `Closes ${formatTime(today[1])}` : "";
}

function nextOpen(shop, now) {
  const index = DAYS.indexOf(now.day);
  const today = spanFor(shop, now.day);
  if (today && today[1] > today[0] && now.mins < today[0]) return `Opens ${formatTime(today[0])}`;
  for (let step = 1; step <= 7; step += 1) {
    const day = DAYS[(index + step) % 7];
    const span = spanFor(shop, day);
    if (span) return step === 1 ? `Opens tomorrow ${formatTime(span[0])}` : `Opens ${day} ${formatTime(span[0])}`;
  }
  return "Hours vary";
}

function status(shop, now = denverNow()) {
  if (isOpen(shop, now)) return { open: true, label: "Open", detail: closeLabel(shop, now) };
  return { open: false, label: "Closed", detail: nextOpen(shop, now) };
}

function miles(from, shop) {
  const toRad = (value) => (value * Math.PI) / 180;
  const dLat = toRad(shop.lat - from.lat);
  const dLng = toRad(shop.lng - from.lng);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(from.lat)) * Math.cos(toRad(shop.lat)) * Math.sin(dLng / 2) ** 2;
  return 3958.8 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatMiles(value) {
  if (value < 0.1) return "< 0.1 mi";
  return `${value.toFixed(value < 10 ? 1 : 0)} mi`;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => (
    { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]
  ));
}

function money(value) {
  return `$${value}`;
}

function previewItems(shop) {
  return shop.menu.flatMap((group) => group.items.map((item) => ({ ...item, cat: group.cat }))).slice(0, 2);
}

function matches(shop) {
  const query = state.query.trim().toLowerCase();
  if (query) {
    const haystack = [
      shop.name,
      shop.neighborhood,
      shop.address,
      shop.deal || "",
      shop.blurb,
      ...shop.menu.flatMap((group) => [group.cat, ...group.items.flatMap((item) => [item.name, item.note])]),
    ].join(" ").toLowerCase();
    if (!haystack.includes(query)) return false;
  }
  if (state.filters.has("open") && !isOpen(shop)) return false;
  if (state.filters.has("delivery") && !shop.services.includes("delivery")) return false;
  if (state.filters.has("pickup") && !shop.services.includes("pickup")) return false;
  if (state.filters.has("rec") && !shop.types.includes("recreational")) return false;
  if (state.filters.has("med") && !shop.types.includes("medical")) return false;
  if (state.filters.has("deal") && !shop.deal) return false;
  const categories = {
    flower: "Flower",
    edibles: "Edibles",
    vapes: "Vapes",
    concentrates: "Concentrates",
    "pre-rolls": "Pre-rolls",
  };
  for (const [key, label] of Object.entries(categories)) {
    if (state.filters.has(key) && !shop.menu.some((group) => group.cat === label)) return false;
  }
  return true;
}

function visibleShops() {
  const list = SHOPS.filter(matches);
  const origin = state.origin;
  if (state.sort === "rating") {
    list.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  } else if (state.sort === "name") {
    list.sort((a, b) => a.name.localeCompare(b.name));
  } else {
    list.sort((a, b) => miles(origin, a) - miles(origin, b));
  }
  return list;
}

function toast(message) {
  const node = $("toast");
  node.textContent = message;
  node.classList.add("is-on");
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => node.classList.remove("is-on"), 3400);
}

function renderFilters() {
  $("filters").innerHTML = chips.map(([id, label]) => `
    <button class="chip" type="button" data-filter="${id}" aria-pressed="${state.filters.has(id)}">${label}</button>
  `).join("") + `
    <span class="spacer"></span>
    <label class="sort">Sort
      <select id="sort">
        <option value="nearest" ${state.sort === "nearest" ? "selected" : ""}>Nearest</option>
        <option value="rating" ${state.sort === "rating" ? "selected" : ""}>Top rated</option>
        <option value="name" ${state.sort === "name" ? "selected" : ""}>Name</option>
      </select>
    </label>
  `;
}

function renderList(shops) {
  const place = state.located ? "you" : state.originLabel;
  $("count").textContent = `${shops.length} shop${shops.length === 1 ? "" : "s"}`;
  $("origin").textContent = `from ${place}`;
  if (!shops.length) {
    $("cards").innerHTML = `
      <li class="empty">
        <span class="icon icon-shop" aria-hidden="true"></span>
        <p>Nothing matches that search.</p>
        <button type="button" id="clear">Clear search and filters</button>
      </li>`;
    return;
  }
  const now = denverNow();
  $("cards").innerHTML = shops.map((shop) => {
    const shopStatus = status(shop, now);
    const distance = formatMiles(miles(state.origin, shop));
    const tags = [
      ...shop.types.map((type) => (type === "recreational" ? "Rec" : "Medical")),
      ...shop.services.map((service) => (service === "delivery" ? "Delivery" : "Pickup")),
    ];
    const preview = previewItems(shop).map((item) => `
      <div class="preview-row">
        <span>${escapeHtml(item.name)} <span class="note">${escapeHtml(item.note)}</span></span>
        <span>${money(item.price)}</span>
      </div>
    `).join("");
    return `
      <li>
        <button class="card ${shop.id === state.selected ? "is-selected" : ""}" type="button" data-id="${shop.id}">
          <div class="card-top">
            <h2>${escapeHtml(shop.name)}</h2>
            <span class="miles">${distance}</span>
          </div>
          <div class="meta">
            <span>${escapeHtml(shop.neighborhood)}</span>
            <span class="dot">·</span>
            <span class="${shopStatus.open ? "open" : "closed"}">${shopStatus.label}</span>
            <span class="dot">·</span>
            <span>${escapeHtml(shopStatus.detail)}</span>
          </div>
          <div class="meta">
            <span class="icon icon-star" aria-hidden="true"></span>
            <span>${shop.rating.toFixed(1)} · ${shop.reviews} reviews</span>
          </div>
          <div class="tags">${tags.map((tag) => `<span class="tag">${tag}</span>`).join("")}</div>
          ${shop.deal ? `<p class="deal">${escapeHtml(shop.deal)}</p>` : ""}
          <div class="preview">${preview}</div>
        </button>
      </li>`;
  }).join("");
}

function hoursTable(shop) {
  return DAYS.map((day) => {
    const span = spanFor(shop, day);
    const label = span
      ? `${formatTime(span[0])} – ${formatTime(span[1])}`
      : "Closed";
    return `<div class="menu-row"><span>${day}</span><span>${label}</span></div>`;
  }).join("");
}

function renderDetail() {
  const panel = $("detail");
  const shop = SHOPS.find((item) => item.id === state.selected);
  const showing = Boolean(shop && matches(shop));
  panel.classList.toggle("is-open", showing);
  panel.setAttribute("aria-hidden", String(!showing));
  if (!showing) {
    panel.innerHTML = "";
    document.title = `Grove — ${CITY.name} dispensaries`;
    return;
  }
  const shopStatus = status(shop);
  document.title = `${shop.name} — Grove`;
  const typeLabel = shop.types.map((type) => (type === "recreational" ? "Recreational" : "Medical")).join(" · ");
  const serviceBits = [
    shop.services.includes("pickup") ? `<li><span class="icon icon-bag" aria-hidden="true"></span> Pickup</li>` : "",
    shop.services.includes("delivery") ? `<li><span class="icon icon-truck" aria-hidden="true"></span> Delivery</li>` : "",
  ].join("");
  const menu = shop.menu.map((group) => `
    <h3>${escapeHtml(group.cat)}</h3>
    ${group.items.map((item) => `
      <div class="menu-row">
        <span><strong>${escapeHtml(item.name)}</strong><br><span class="note">${escapeHtml(item.note)}</span></span>
        <span class="price">${money(item.price)}</span>
      </div>
    `).join("")}
  `).join("");
  const directions = `https://www.google.com/maps/dir/?api=1&destination=${shop.lat},${shop.lng}`;
  panel.innerHTML = `
    <div class="detail-bar">
      <span>${escapeHtml(shop.neighborhood)}</span>
      <button class="icon-btn" type="button" id="close-detail" aria-label="Close shop">
        <span class="icon icon-close" aria-hidden="true"></span>
      </button>
    </div>
    <div class="detail-body">
      <h2>${escapeHtml(shop.name)}</h2>
      <p class="kicker">${escapeHtml(typeLabel)}</p>
      <p class="status-line">
        <span class="icon icon-clock" aria-hidden="true"></span>
        <span class="${shopStatus.open ? "open" : "closed"}">${shopStatus.label}</span>
        <span>${escapeHtml(shopStatus.detail)}</span>
      </p>
      <p class="rating-line"><span class="icon icon-star" aria-hidden="true"></span> ${shop.rating.toFixed(1)} from ${shop.reviews} sample reviews</p>
      <div class="actions">
        <a href="${directions}" target="_blank" rel="noreferrer">Directions</a>
        <a class="ghost" href="tel:${shop.tel}">${escapeHtml(shop.phone)}</a>
      </div>
      <ul class="facts">
        <li><span class="icon icon-pin" aria-hidden="true"></span> ${escapeHtml(shop.address)}<br>${escapeHtml(shop.city)}</li>
        ${serviceBits}
      </ul>
      ${shop.deal ? `<div class="deal-box">${escapeHtml(shop.deal)}</div>` : ""}
      <p class="blurb">${escapeHtml(shop.blurb)}</p>
      <section class="menu">
        <h3>Menu</h3>
        ${menu}
        <h3>Hours</h3>
        ${hoursTable(shop)}
      </section>
    </div>
  `;
}

let map;
const markers = new Map();
let youMarker;

function pinIcon(active) {
  return L.divIcon({
    className: `pin-wrap${active ? " is-active" : ""}`,
    html: `<span class="pin"></span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 24],
  });
}

function syncMarkers(shops) {
  const ids = new Set(shops.map((shop) => shop.id));
  for (const [id, marker] of markers) {
    if (!ids.has(id)) {
      marker.remove();
      markers.delete(id);
    }
  }
  for (const shop of shops) {
    const icon = pinIcon(shop.id === state.selected);
    let marker = markers.get(shop.id);
    if (!marker) {
      marker = L.marker([shop.lat, shop.lng], { icon, title: shop.name, keyboard: true });
      marker.on("click", () => select(shop.id));
      marker.addTo(map);
      markers.set(shop.id, marker);
    } else {
      marker.setIcon(icon);
    }
    marker.setZIndexOffset(shop.id === state.selected ? 600 : 0);
  }
  if (state.refit) {
    if (shops.length === 1) map.setView([shops[0].lat, shops[0].lng], 14);
    else if (shops.length > 1) map.fitBounds(L.latLngBounds(shops.map((shop) => [shop.lat, shop.lng])).pad(0.18));
    state.refit = false;
  }
  if (state.selected !== state.lastFlown) {
    state.lastFlown = state.selected;
    const shop = shops.find((item) => item.id === state.selected);
    if (shop) map.flyTo([shop.lat, shop.lng], Math.max(map.getZoom(), 14), { duration: 0.45 });
  }
}

function render() {
  const shops = visibleShops();
  if (state.selected && !shops.some((shop) => shop.id === state.selected)) state.selected = "";
  renderList(shops);
  renderDetail();
  if (map) syncMarkers(shops);
}

function select(id, { push = true } = {}) {
  state.selected = id || "";
  const next = state.selected ? `#${state.selected}` : location.pathname + location.search;
  if (push) history.pushState({ id: state.selected }, "", next);
  render();
  if (state.selected) {
    const card = document.querySelector(`.card[data-id="${CSS.escape(state.selected)}"]`);
    card?.scrollIntoView({ block: "nearest" });
  }
}

function clearSearch() {
  state.query = "";
  state.filters.clear();
  state.refit = true;
  $("q").value = "";
  renderFilters();
  render();
}

function initMap() {
  map = L.map("map", { zoomControl: true, scrollWheelZoom: true }).setView([CITY.center.lat, CITY.center.lng], 12);
  L.tileLayer("https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png", {
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>',
    subdomains: "abcd",
    maxZoom: 20,
  }).addTo(map);
  map.zoomControl.setPosition("bottomright");
  setTimeout(() => map.invalidateSize(), 60);
}

function locate() {
  if (!navigator.geolocation) {
    toast("This browser cannot share a location. Distances stay measured from downtown.");
    return;
  }
  $("locate").disabled = true;
  navigator.geolocation.getCurrentPosition(
    (position) => {
      state.origin = { lat: position.coords.latitude, lng: position.coords.longitude };
      state.originLabel = "you";
      state.located = true;
      state.refit = true;
      $("locate").setAttribute("aria-pressed", "true");
      $("locate").disabled = false;
      if (youMarker) youMarker.remove();
      youMarker = L.circleMarker([state.origin.lat, state.origin.lng], {
        radius: 7,
        color: "#1e2b1c",
        weight: 2,
        fillColor: "#e2f26a",
        fillOpacity: 1,
      }).addTo(map);
      render();
    },
    () => {
      $("locate").disabled = false;
      toast("Location is blocked. Distances stay measured from downtown Denver.");
    },
    { enableHighAccuracy: false, timeout: 8000 }
  );
}

function bind() {
  $("q").addEventListener("input", (event) => {
    state.query = event.target.value;
    state.refit = true;
    render();
  });
  $("filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    const key = button.dataset.filter;
    if (state.filters.has(key)) state.filters.delete(key);
    else state.filters.add(key);
    state.refit = true;
    renderFilters();
    render();
  });
  $("filters").addEventListener("change", (event) => {
    if (event.target.id !== "sort") return;
    state.sort = event.target.value;
    render();
  });
  $("cards").addEventListener("click", (event) => {
    if (event.target.closest("#clear")) {
      clearSearch();
      return;
    }
    const card = event.target.closest("[data-id]");
    if (card) select(card.dataset.id);
  });
  $("detail").addEventListener("click", (event) => {
    if (event.target.closest("#close-detail")) select("");
  });
  $("home").addEventListener("click", () => {
    if (state.selected) select("");
    $("list").scrollTo({ top: 0, behavior: "smooth" });
    if (document.body.classList.contains("view-map")) setMapView(false);
  });
  $("locate").addEventListener("click", locate);
  $("view-toggle").addEventListener("click", () => {
    setMapView(!document.body.classList.contains("view-map"));
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && state.selected) select("");
    if (event.key === "/" && document.activeElement !== $("q")) {
      event.preventDefault();
      $("q").focus();
    }
  });
  window.addEventListener("popstate", () => {
    state.selected = location.hash.replace("#", "");
    render();
  });
  window.addEventListener("resize", () => map?.invalidateSize());
}

function setMapView(on) {
  document.body.classList.toggle("view-map", on);
  $("view-toggle").innerHTML = on
    ? `<span class="icon icon-shop" aria-hidden="true"></span> List`
    : `<span class="icon icon-pin" aria-hidden="true"></span> Map`;
  setTimeout(() => map?.invalidateSize(), 40);
}

function enter() {
  document.documentElement.classList.add("aged");
  sessionStorage.setItem("grove-age", "yes");
  if (!SHOPS.some((shop) => shop.id === state.selected)) state.selected = "";
  initMap();
  renderFilters();
  bind();
  render();
  setMapView(false);
}

function initGate() {
  if (sessionStorage.getItem("grove-age") === "yes") {
    enter();
    return;
  }
  $("gate-yes").addEventListener("click", enter);
  $("gate-no").addEventListener("click", () => {
    $("gate-card").innerHTML = `
      <span class="icon icon-leaf gate-mark" aria-hidden="true"></span>
      <h1>Come back at 21.</h1>
      <p>Grove is a dispensary finder for adults.</p>
    `;
  });
}

initGate();
