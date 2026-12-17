import { CITY, MENU_READ, SHOPS } from "./data.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const LOC_RADIUS_MI = 55;
const DEFAULT_ZOOM = 12;

const state = {
  query: "",
  filters: new Set(),
  sort: "nearest",
  pane: "auto",
  cat: "All",
  highlight: "",
  selected: location.hash.replace("#", ""),
  origin: { ...CITY.center },
  originLabel: CITY.label,
  located: false,
  refit: true,
  hover: "",
  mapMoved: false,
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

const categories = {
  flower: "Flower",
  edibles: "Edibles",
  vapes: "Vapes",
  concentrates: "Concentrates",
  "pre-rolls": "Pre-rolls",
};

const STAPLES = [
  ["eighth", "Eighths"],
  ["gummies", "Gummies"],
  ["rosin", "Rosin"],
  ["cart", "Carts"],
  ["pre-roll", "Pre-rolls"],
];

function readSearchFromUrl() {
  const params = new URLSearchParams(location.search);
  state.query = params.get("q") || "";
  const sort = params.get("sort");
  state.sort = ["nearest", "price", "name"].includes(sort) ? sort : "nearest";
  state.filters.clear();
  for (const key of (params.get("f") || "").split(",")) {
    if (chips.some(([id]) => id === key)) state.filters.add(key);
  }
  state.pane = "auto";
}

readSearchFromUrl();

function localNow(date = new Date()) {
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
  return (shop.hours && shop.hours[day]) || null;
}

function hasHours(shop) {
  return Boolean(shop.hours && Object.keys(shop.hours).length);
}

function isOpen(shop, now = localNow()) {
  if (!hasHours(shop)) return null;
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

function status(shop, now = localNow()) {
  const open = isOpen(shop, now);
  if (open == null) return { open: null, label: "Hours not listed", detail: "" };
  if (open) return { open: true, label: "Open", detail: closeLabel(shop, now) };
  return { open: false, label: "Closed", detail: nextOpen(shop, now) };
}

function statusClass(shopStatus) {
  if (shopStatus.open === true) return "open";
  if (shopStatus.open === false) return "closed";
  return "unknown";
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
  const amount = Math.round(Number(value) * 100) / 100;
  if (!Number.isFinite(amount)) return "";
  return Number.isInteger(amount) ? `$${amount}` : `$${amount.toFixed(2)}`;
}

function minPrice(shop) {
  const prices = shop.menu.flatMap((group) => group.items.map((item) => item.price));
  return prices.length ? Math.min(...prices) : null;
}

function openCount(shops) {
  const now = localNow();
  return shops.filter((shop) => isOpen(shop, now) === true).length;
}

function readLabel(iso) {
  if (!iso) return "";
  return new Intl.DateTimeFormat("en-US", {
    timeZone: CITY.timezone,
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZoneName: "short",
  }).format(new Date(iso));
}

function chipMatch(shop) {
  if (state.filters.has("open") && isOpen(shop) !== true) return false;
  if (state.filters.has("delivery") && !shop.services.includes("delivery")) return false;
  if (state.filters.has("pickup") && !shop.services.includes("pickup")) return false;
  if (state.filters.has("rec") && !shop.types.includes("recreational")) return false;
  if (state.filters.has("med") && !shop.types.includes("medical")) return false;
  if (state.filters.has("deal") && !shop.deal) return false;
  for (const [key, label] of Object.entries(categories)) {
    if (state.filters.has(key) && !shop.menu.some((group) => group.cat === label)) return false;
  }
  return true;
}

function shopBlob(shop) {
  return [
    shop.name,
    shop.neighborhood,
    shop.address,
    shop.deal || "",
    shop.blurb,
    ...shop.menu.flatMap((group) => [group.cat, ...group.items.flatMap((item) => [item.name, item.note])]),
  ].join(" ").toLowerCase();
}

function visibleShops() {
  const query = state.query.trim().toLowerCase();
  const list = SHOPS.filter((shop) => chipMatch(shop) && (!query || shopBlob(shop).includes(query)));
  const origin = state.origin;
  if (state.sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === "price") {
    list.sort((a, b) => (minPrice(a) ?? Infinity) - (minPrice(b) ?? Infinity) || miles(origin, a) - miles(origin, b));
  }
  else list.sort((a, b) => miles(origin, a) - miles(origin, b));
  return list;
}

function wantedCategories() {
  return Object.entries(categories).filter(([key]) => state.filters.has(key)).map(([, label]) => label);
}

function priceHits() {
  const query = state.query.trim().toLowerCase();
  const wanted = wantedCategories();
  if (query.length < 2 && !wanted.length) return [];
  const hits = [];
  for (const shop of SHOPS) {
    if (!chipMatch(shop)) continue;
    for (const group of shop.menu) {
      if (wanted.length && !wanted.includes(group.cat)) continue;
      for (const item of group.items) {
        const blob = `${item.name} ${item.note} ${group.cat}`.toLowerCase();
        if (query.length >= 2 && !blob.includes(query)) continue;
        hits.push({ shop, item, cat: group.cat });
      }
    }
  }
  hits.sort((a, b) => a.item.price - b.item.price || miles(state.origin, a.shop) - miles(state.origin, b.shop));
  return hits;
}

function activePane(hits) {
  if (!hits.length || state.pane === "shops") return "shops";
  if (state.pane === "prices") return "prices";
  return state.query.trim().length >= 2 ? "prices" : "shops";
}

const DEAL_GENERIC = new Set([
  "eighth", "eighths", "gummies", "gummy", "rosin", "cart", "carts",
  "pre", "roll", "rolls", "hybrid", "indica", "sativa", "house", "single",
]);

function productTokens(name) {
  return name.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 3 && !DEAL_GENERIC.has(word));
}

function dealHasWord(deal, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(deal);
}

function dealNote(shop, item, cat) {
  if (!shop.deal || !item) return "";
  const deal = shop.deal.toLowerCase();
  if (productTokens(item.name).some((word) => dealHasWord(deal, word))) return shop.deal;
  const namesAnother = shop.menu.some((group) => group.items.some((other) => (
    other !== item && productTokens(other.name).some((word) => dealHasWord(deal, word))
  )));
  if (namesAnother) return "";
  const stem = (cat || "").toLowerCase().replace(/s$/, "");
  if (stem.length >= 4 && deal.includes(stem)) return shop.deal;
  return "";
}

function stapleFloor(term) {
  let best = null;
  const query = term.toLowerCase();
  for (const shop of SHOPS) {
    if (!chipMatch(shop)) continue;
    for (const group of shop.menu) {
      for (const item of group.items) {
        const blob = `${item.name} ${item.note} ${group.cat}`.toLowerCase();
        if (!blob.includes(query)) continue;
        const nearer = best && item.price === best.price && miles(state.origin, shop) < miles(state.origin, best.shop);
        if (!best || item.price < best.price || nearer) best = { price: item.price, shop };
      }
    }
  }
  return best;
}

function writeUrl() {
  const url = new URL(location.href);
  const query = state.query.trim();
  if (query) url.searchParams.set("q", query);
  else url.searchParams.delete("q");
  if (state.filters.size) url.searchParams.set("f", [...state.filters].join(","));
  else url.searchParams.delete("f");
  if (state.sort !== "nearest") url.searchParams.set("sort", state.sort);
  else url.searchParams.delete("sort");
  history.replaceState({ id: state.selected }, "", url);
}

function renderCompare() {
  const node = $("compare");
  const show = !state.query.trim() && state.filters.size === 0 && activePane(priceHits()) === "shops";
  if (!show) {
    node.hidden = true;
    node.innerHTML = "";
    return;
  }
  const buttons = STAPLES.map(([term, label]) => {
    const best = stapleFloor(term);
    if (!best) return "";
    const title = `Lowest at ${best.shop.name}`;
    return `<button type="button" data-staple="${term}" title="${escapeHtml(title)}">${label} <span>from ${money(best.price)}</span></button>`;
  }).join("");
  node.hidden = !buttons;
  node.innerHTML = buttons ? `<span class="compare-label">Compare</span>${buttons}` : "";
}

function rangeLine(shop) {
  return shop.menu.slice(0, 3).map((group) => {
    if (!group.items.length) return "";
    const min = Math.min(...group.items.map((item) => item.price));
    return `<span>${escapeHtml(group.cat)} ${money(min)}</span>`;
  }).join("");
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
        <option value="price" ${state.sort === "price" ? "selected" : ""}>Lowest shelf</option>
        <option value="name" ${state.sort === "name" ? "selected" : ""}>Name</option>
      </select>
    </label>
  `;
}

function renderPrices(hits) {
  const shops = new Set(hits.map((hit) => hit.shop.id)).size;
  const best = hits[0];
  const place = state.located ? "from you" : `from ${state.originLabel}`;
  $("count").textContent = `${hits.length} price${hits.length === 1 ? "" : "s"}`;
  $("origin").textContent = `Cheapest is ${money(best.item.price)} at ${best.shop.name} · ${shops} shop${shops === 1 ? "" : "s"} · ${place}`;
  const now = localNow();
  $("cards").innerHTML = hits.map((hit, index) => {
    const shopStatus = status(hit.shop, now);
    const note = dealNote(hit.shop, hit.item, hit.cat);
    return `
      <li>
        <button class="hit${index === 0 ? " is-lowest" : ""}" type="button" data-id="${hit.shop.id}" data-cat="${escapeHtml(hit.cat)}" data-name="${escapeHtml(hit.item.name)}">
          <span class="hit-price">${money(hit.item.price)}</span>
          <span class="hit-main">
            <span class="hit-name">${escapeHtml(hit.item.name)} <span class="note">${escapeHtml(hit.item.note)}</span>${index === 0 ? `<span class="badge lowest">Lowest</span>` : ""}</span>
            <span class="hit-shop">${escapeHtml(hit.shop.name)} · ${escapeHtml(hit.shop.neighborhood)} · ${formatMiles(miles(state.origin, hit.shop))} · <span class="${statusClass(shopStatus)}">${shopStatus.label}</span></span>
            ${note ? `<span class="deal">${escapeHtml(note)}</span>` : ""}
          </span>
        </button>
      </li>`;
  }).join("");
}

function renderShops(shops) {
  const place = state.located ? "from you" : `from ${state.originLabel}`;
  const open = openCount(shops);
  $("count").textContent = `${shops.length} shop${shops.length === 1 ? "" : "s"}`;
  $("origin").textContent = `${open} open now · ${place}`;
  if (!shops.length) {
    $("cards").innerHTML = `
      <li class="empty">
        <p>Nothing matches.</p>
        <button type="button" id="clear">Clear search</button>
      </li>`;
    return;
  }
  const now = localNow();
  $("cards").innerHTML = shops.map((shop) => {
    const shopStatus = status(shop, now);
    const medicalOnly = shop.types.includes("medical") && !shop.types.includes("recreational");
    const floor = minPrice(shop);
    const rate = Number.isFinite(shop.rating)
      ? `<span class="rate"><span class="icon icon-star" aria-hidden="true"></span>${shop.rating.toFixed(1)}</span>`
      : "";
    return `
      <li>
        <button class="card ${shop.id === state.selected ? "is-selected" : ""}" type="button" data-id="${shop.id}">
          <div class="card-top">
            <h2>${escapeHtml(shop.name)}</h2>
            <span class="price-floor">${floor == null ? "Menu not listed" : `from ${money(floor)}`}</span>
            <span class="miles">${formatMiles(miles(state.origin, shop))}</span>
          </div>
          <p class="meta">
            ${rate}
            ${shop.reviews ? `<span>${shop.reviews}</span>` : ""}
            <span class="${statusClass(shopStatus)}">${shopStatus.label}</span>
            <span>${escapeHtml(shopStatus.detail)}</span>
            <span>${escapeHtml(shop.neighborhood)}</span>
            ${medicalOnly ? `<span class="badge">Medical</span>` : ""}
            ${shop.services.includes("delivery") ? "<span>Delivery</span>" : ""}
          </p>
          <p class="ranges">${rangeLine(shop)}</p>
          ${shop.deal ? `<p class="deal">${escapeHtml(shop.deal)}</p>` : ""}
        </button>
      </li>`;
  }).join("");
}

function renderPane(hits, shops) {
  const pane = activePane(hits);
  const showSwitch = hits.length > 0 && (state.query.trim().length >= 2 || wantedCategories().length > 0);
  $("pane").innerHTML = showSwitch ? `
    <button type="button" data-pane="prices" aria-pressed="${pane === "prices"}">Prices ${hits.length}</button>
    <button type="button" data-pane="shops" aria-pressed="${pane === "shops"}">Shops ${shops.length}</button>
  ` : "";
  if (pane === "prices") renderPrices(hits);
  else renderShops(shops);
  return pane;
}

function hoursTable(shop) {
  if (!hasHours(shop)) return `<div class="menu-row"><span>Hours</span><span>Not listed</span></div>`;
  const today = localNow().day;
  return DAYS.map((day) => {
    const span = spanFor(shop, day);
    const label = span ? `${formatTime(span[0])} – ${formatTime(span[1])}` : "Closed";
    return `<div class="menu-row${day === today ? " is-today" : ""}"><span>${day}</span><span>${label}</span></div>`;
  }).join("");
}

function renderDetail() {
  const panel = $("detail");
  const shop = SHOPS.find((item) => item.id === state.selected);
  const showing = Boolean(shop);
  panel.classList.toggle("is-open", showing);
  panel.setAttribute("aria-hidden", String(!showing));
  if (!showing) {
    panel.innerHTML = "";
    const query = state.query.trim();
    document.title = query ? `${query} — 710` : "710 — shops within 50 miles of 01247";
    return;
  }
  const shopStatus = status(shop);
  document.title = `${shop.name} — 710`;
  const typeLabel = shop.types.map((type) => (type === "recreational" ? "Recreational" : "Medical")).join(" · ");
  const cats = ["All", ...shop.menu.map((group) => group.cat)];
  if (!cats.includes(state.cat)) state.cat = "All";
  const groups = state.cat === "All" ? shop.menu : shop.menu.filter((group) => group.cat === state.cat);
  const menu = groups.map((group) => `
    <h3>${escapeHtml(group.cat)}</h3>
    ${group.items.map((item) => `
      <div class="menu-row${item.name === state.highlight ? " is-hit" : ""}">
        <span class="item-name">${escapeHtml(item.name)}</span>
        <span class="note">${escapeHtml(item.note)}</span>
        <span class="price">${money(item.price)}</span>
      </div>
    `).join("")}
  `).join("");
  panel.innerHTML = `
    <div class="detail-bar">
      <span>${escapeHtml(shop.neighborhood)} · ${formatMiles(miles(state.origin, shop))}</span>
      <button class="icon-btn" type="button" id="close-detail" aria-label="Close shop">
        <span class="icon icon-close" aria-hidden="true"></span>
      </button>
    </div>
    <div class="detail-body">
      <h2>${escapeHtml(shop.name)}</h2>
      <p class="kicker">${escapeHtml(typeLabel)}</p>
      <p class="status-line">
        <span class="icon icon-clock" aria-hidden="true"></span>
        <span class="${statusClass(shopStatus)}">${shopStatus.label}</span>
        <span>${escapeHtml(shopStatus.detail)}</span>
      </p>
      ${Number.isFinite(shop.rating) ? `<p class="rating-line"><span class="rate"><span class="icon icon-star" aria-hidden="true"></span>${shop.rating.toFixed(1)}</span> ${shop.reviews || ""} reviews</p>` : ""}
      <div class="actions">
        <button type="button" id="copy-address">Copy address</button>
        ${shop.tel ? `<a class="ghost" href="tel:${shop.tel}">${escapeHtml(shop.phone)}</a>` : ""}
        ${shop.menuUrl ? `<a class="ghost" href="${escapeHtml(shop.menuUrl)}" target="_blank" rel="noopener">Published menu</a>` : ""}
      </div>
      <ul class="facts">
        <li><span class="icon icon-pin" aria-hidden="true"></span> ${escapeHtml(shop.address)}<br>${escapeHtml(shop.city)}</li>
        ${shop.license ? `<li>MA CCC ${escapeHtml(shop.license)}${shop.legalName ? ` · ${escapeHtml(shop.legalName)}` : ""}</li>` : `<li>${shop.state && shop.state !== "MA" ? `${escapeHtml(shop.state)} shop. Not a Massachusetts CCC license.` : "No active Massachusetts CCC retail license matched this address."}</li>`}
        ${shop.services.includes("pickup") ? `<li><span class="icon icon-bag" aria-hidden="true"></span> Pickup</li>` : ""}
        ${shop.services.includes("delivery") ? `<li><span class="icon icon-truck" aria-hidden="true"></span> Delivery</li>` : ""}
      </ul>
      ${shop.deal ? `<div class="deal-box">${escapeHtml(shop.deal)}</div>` : ""}
      ${shop.blurb ? `<p class="blurb">${escapeHtml(shop.blurb)}</p>` : ""}
      <div class="tabs">
        ${cats.map((cat) => `<button type="button" data-cat="${escapeHtml(cat)}" aria-pressed="${cat === state.cat}">${escapeHtml(cat)}</button>`).join("")}
      </div>
      <section class="menu">
        ${menu}
        <h3>Hours</h3>
        <div class="hours">${hoursTable(shop)}</div>
      </section>
      <p class="menu-note">${shop.menu.length ? `Shelf prices read ${escapeHtml(readLabel(shop.menuRead))} from the shop's published menu. Tax is added at checkout.` : "No priced items were on the published menu when it was read."} This site is not a store.</p>
    </div>
  `;
  if (state.highlight) panel.querySelector(".is-hit")?.scrollIntoView({ block: "nearest" });
}

const mapState = { map: null, markers: null, you: null, fitting: false, fitKey: "", fitSpots: null };

function ensureMap() {
  if (mapState.map || typeof L === "undefined") return mapState.map;
  const map = L.map("map", {
    zoomControl: false,
    attributionControl: true,
    minZoom: 7,
    scrollWheelZoom: true,
  }).setView([CITY.center.lat, CITY.center.lng], DEFAULT_ZOOM);

  // Open map tiles — no API key. OSM data via community tile host + required attribution.
  L.tileLayer("https://tile.openstreetmap.de/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>',
  }).addTo(map);

  map.on("zoomend", syncZoom);
  map.on("dragstart", () => { state.mapMoved = true; });
  map.on("zoomstart", () => {
    if (!mapState.programmatic) state.mapMoved = true;
  });
  map.getContainer().addEventListener("wheel", () => { state.mapMoved = true; }, { passive: true });
  mapState.map = map;
  mapState.markers = L.layerGroup().addTo(map);
  new ResizeObserver(() => {
    if (state.mapMoved || mapState.fitting) return;
    fitShops(mapState.fitSpots || SHOPS);
  }).observe(map.getContainer());
  return map;
}

function pinIcon(shop, flags, price) {
  const label = price != null
    ? `<span class="map-price">${money(price)}</span><span class="map-name">${escapeHtml(shop.name)}</span>`
    : `<span class="map-name">${escapeHtml(shop.name)}</span>`;
  const classes = [
    "leaflet-div-icon",
    "map-pin",
    flags.active ? "is-active" : "",
    flags.closed ? "is-closed" : "",
    flags.hover ? "is-hover" : "",
    flags.cheap ? "is-cheap" : "",
  ].filter(Boolean).join(" ");
  return L.divIcon({
    className: classes,
    html: `<span class="mark" aria-hidden="true"></span>${label}`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function syncZoom() {
  const map = mapState.map;
  if (!map) return;
  map.getContainer().classList.toggle("is-zoomed", map.getZoom() >= 13);
}

function fitShops(shops) {
  const map = mapState.map;
  if (!map || mapState.fitting) return false;
  map.invalidateSize({ pan: false, animate: false });
  const rect = map.getContainer().getBoundingClientRect();
  const w = Math.round(rect.width);
  const h = Math.round(rect.height);
  if (w < 200 || h < 200) return false;
  const list = shops?.length ? shops : SHOPS;
  const originKey = state.located ? `${state.origin.lat.toFixed(3)},${state.origin.lng.toFixed(3)}` : "0";
  const key = `${w}x${h}:${list.map((shop) => shop.id).sort().join(",")}:${originKey}`;
  if (key === mapState.fitKey && !state.refit) return true;
  let extra = list;
  if (state.located && miles(CITY.center, state.origin) < LOC_RADIUS_MI) {
    const withYou = [...list, state.origin];
    const needed = map.getBoundsZoom(L.latLngBounds(withYou.map((spot) => [spot.lat, spot.lng])).pad(0.2), false);
    extra = needed < map.getMinZoom() ? list : withYou;
  }
  mapState.fitting = true;
  mapState.programmatic = true;
  try {
    if (extra.length === 1) {
      map.setView([extra[0].lat, extra[0].lng], DEFAULT_ZOOM, { animate: false });
    } else {
      const bounds = L.latLngBounds(extra.map((spot) => [spot.lat, spot.lng]));
      map.fitBounds(bounds.pad(0.2), { animate: false, maxZoom: 14 });
    }
    mapState.fitKey = key;
    state.refit = false;
    syncZoom();
    return true;
  } finally {
    mapState.fitting = false;
    mapState.programmatic = false;
  }
}

function renderMap(shops, hits) {
  const map = ensureMap();
  if (!map || !mapState.markers) return;

  const cheapest = new Map();
  for (const hit of hits) {
    const prev = cheapest.get(hit.shop.id);
    if (prev == null || hit.item.price < prev) cheapest.set(hit.shop.id, hit.item.price);
  }

  mapState.markers.clearLayers();
  const now = localNow();
  let cheapId = "";
  let cheapPrice = Infinity;
  for (const [id, price] of cheapest) {
    if (price < cheapPrice) {
      cheapPrice = price;
      cheapId = id;
    }
  }
  for (const shop of shops) {
    const active = shop.id === state.selected;
    const price = cheapest.get(shop.id);
    const marker = L.marker([shop.lat, shop.lng], {
      icon: pinIcon(shop, {
        active,
        closed: isOpen(shop, now) === false,
        hover: shop.id === state.hover,
        cheap: price != null && shop.id === cheapId,
      }, price),
      keyboard: true,
      title: `${shop.name}${isOpen(shop, now) === false ? " (closed)" : isOpen(shop, now) == null ? " (hours not listed)" : ""}`,
      riseOnHover: true,
      zIndexOffset: active ? 600 : shop.id === state.hover ? 400 : 0,
    });
    marker.on("click", () => select(shop.id));
    mapState.markers.addLayer(marker);
    marker.getElement()?.setAttribute("data-shop", shop.id);
  }

  if (mapState.you) {
    map.removeLayer(mapState.you);
    mapState.you = null;
  }
  if (state.located && miles(CITY.center, state.origin) < LOC_RADIUS_MI) {
    mapState.you = L.circleMarker([state.origin.lat, state.origin.lng], {
      radius: 7,
      className: "map-you-layer",
      color: "#fff",
      weight: 2,
      fillColor: "#2f6fed",
      fillOpacity: 1,
    }).addTo(map);
  }

  mapState.fitSpots = shops;
  if (state.refit) {
    state.mapMoved = false;
    fitShops(shops);
  }
  syncZoom();
}

function shopsForMap(pane, hits, shops) {
  if (pane !== "prices") return shops;
  const ids = new Set(hits.map((hit) => hit.shop.id));
  return SHOPS.filter((shop) => ids.has(shop.id));
}

function render() {
  const hits = priceHits();
  const shops = visibleShops();
  const pane = renderPane(hits, shops);
  const mapped = shopsForMap(pane, hits, shops);
  if (state.selected && pane === "shops" && !shops.some((shop) => shop.id === state.selected)) state.selected = "";
  renderDetail();
  renderCompare();
  renderMap(mapped, pane === "prices" ? hits : []);
  $("clear-q").hidden = !state.query;
}

function ensureVisible(shop) {
  const map = mapState.map;
  if (!map || !shop) return;
  if (map.getBounds().contains([shop.lat, shop.lng])) return;
  map.panTo([shop.lat, shop.lng], { animate: true });
}

function select(id, extra = {}) {
  const previous = state.selected;
  state.selected = id || "";
  state.cat = extra.cat || "All";
  state.highlight = extra.name || "";
  const next = state.selected ? `#${state.selected}` : location.pathname + location.search;
  if (extra.push !== false) history.pushState({ id: state.selected }, "", next);
  const shop = SHOPS.find((item) => item.id === state.selected);
  ensureVisible(shop);
  render();
  if (state.selected && state.selected !== previous && !state.highlight) $("close-detail")?.focus();
  else if (!state.selected && previous) {
    const marker = document.querySelector(`.map-pin[data-shop="${CSS.escape(previous)}"]`);
    if (document.body.classList.contains("view-map") && marker) marker.focus();
    else document.querySelector(`[data-id="${CSS.escape(previous)}"]`)?.focus();
  }
  if (state.selected && !extra.name) {
    document.querySelector(`.card[data-id="${CSS.escape(state.selected)}"]`)?.scrollIntoView({ block: "nearest" });
  }
}

function applyQuery(query) {
  state.query = query;
  state.pane = "auto";
  state.refit = true;
  $("q").value = query;
  writeUrl();
  render();
}

function clearSearch() {
  state.query = "";
  state.filters.clear();
  state.pane = "auto";
  state.refit = true;
  $("q").value = "";
  writeUrl();
  renderFilters();
  render();
}

function locate() {
  if (!navigator.geolocation) {
    toast("This browser cannot share a location. Distances stay measured from 01247.");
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
      render();
    },
    () => {
      $("locate").disabled = false;
      toast("Location is blocked. Distances stay measured from ZIP 01247.");
    },
    { enableHighAccuracy: false, timeout: 8000 }
  );
}

function bind() {
  $("q").value = state.query;
  $("q").addEventListener("input", (event) => {
    state.query = event.target.value;
    state.pane = "auto";
    state.refit = true;
    writeUrl();
    render();
  });
  $("clear-q").addEventListener("click", () => {
    applyQuery("");
    $("q").focus();
  });
  $("compare").addEventListener("click", (event) => {
    const button = event.target.closest("[data-staple]");
    if (!button) return;
    applyQuery(button.dataset.staple);
  });
  $("filters").addEventListener("click", (event) => {
    const button = event.target.closest("[data-filter]");
    if (!button) return;
    const key = button.dataset.filter;
    if (state.filters.has(key)) state.filters.delete(key);
    else state.filters.add(key);
    state.refit = true;
    writeUrl();
    renderFilters();
    render();
  });
  $("filters").addEventListener("change", (event) => {
    if (event.target.id !== "sort") return;
    state.sort = event.target.value;
    writeUrl();
    render();
  });
  $("pane").addEventListener("click", (event) => {
    const button = event.target.closest("[data-pane]");
    if (!button) return;
    state.pane = button.dataset.pane;
    state.refit = true;
    render();
  });
  $("cards").addEventListener("pointerover", (event) => {
    const row = event.target.closest("[data-id]");
    const id = row?.dataset.id || "";
    if (id === state.hover) return;
    state.hover = id;
    document.querySelectorAll(".map-pin").forEach((pin) => {
      pin.classList.toggle("is-hover", pin.dataset.shop === id);
    });
  });
  $("cards").addEventListener("pointerleave", () => {
    state.hover = "";
    document.querySelectorAll(".map-pin.is-hover").forEach((pin) => pin.classList.remove("is-hover"));
  });
  $("cards").addEventListener("click", (event) => {
    if (event.target.closest("#clear")) {
      clearSearch();
      return;
    }
    const hit = event.target.closest(".hit");
    if (hit) {
      select(hit.dataset.id, { cat: hit.dataset.cat, name: hit.dataset.name });
      return;
    }
    const card = event.target.closest("[data-id]");
    if (card) select(card.dataset.id);
  });
  $("detail").addEventListener("click", async (event) => {
    const tab = event.target.closest("[data-cat]");
    if (tab) {
      state.cat = tab.dataset.cat;
      state.highlight = "";
      renderDetail();
      return;
    }
    if (event.target.closest("#close-detail")) {
      select("");
      return;
    }
    if (!event.target.closest("#copy-address")) return;
    const shop = SHOPS.find((item) => item.id === state.selected);
    if (!shop) return;
    const text = `${shop.address}, ${shop.city}`;
    try {
      await navigator.clipboard.writeText(text);
      toast("Address copied.");
    } catch {
      toast(text);
    }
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
    const previousQuery = state.query;
    const previousFilters = [...state.filters].sort().join(",");
    readSearchFromUrl();
    const nextFilters = [...state.filters].sort().join(",");
    if (previousQuery !== state.query || previousFilters !== nextFilters) {
      state.refit = true;
      state.mapMoved = false;
    }
    state.selected = location.hash.replace("#", "");
    state.cat = "All";
    state.highlight = "";
    $("q").value = state.query;
    renderFilters();
    render();
  });
  $("zoom-in").addEventListener("click", () => {
    state.mapMoved = true;
    mapState.map?.zoomIn();
  });
  $("zoom-out").addEventListener("click", () => {
    state.mapMoved = true;
    mapState.map?.zoomOut();
  });
  $("zoom-fit").addEventListener("click", () => {
    state.mapMoved = false;
    state.refit = true;
    mapState.fitKey = "";
    const hits = priceHits();
    const pane = activePane(hits);
    const shops = shopsForMap(pane, hits, visibleShops());
    mapState.fitSpots = shops;
    fitShops(shops);
  });
  window.addEventListener("resize", () => mapState.map?.invalidateSize());
}

function setMapView(on) {
  document.body.classList.toggle("view-map", on);
  $("view-toggle").textContent = on ? "List" : "Map";
  if (on) requestAnimationFrame(() => {
    const map = ensureMap();
    map?.invalidateSize();
    const hits = priceHits();
    const pane = activePane(hits);
    renderMap(shopsForMap(pane, hits, visibleShops()), pane === "prices" ? hits : []);
  });
}

function enter() {
  document.documentElement.classList.add("aged");
  sessionStorage.setItem("710-age", "yes");
  $("gate")?.remove();
  if (!SHOPS.some((shop) => shop.id === state.selected)) state.selected = "";
  const stamp = $("read-at");
  if (stamp) stamp.textContent = MENU_READ ? `Menus read ${readLabel(MENU_READ)}.` : "";
  renderFilters();
  bind();
  render();
  setMapView(false);
}

function initGate() {
  if (sessionStorage.getItem("710-age") === "yes") {
    enter();
    return;
  }
  $("gate-yes").addEventListener("click", enter);
  $("gate-no").addEventListener("click", () => {
    $("gate-card").innerHTML = `
      <p class="gate-kicker">21 and over</p>
      <h1>710</h1>
      <p>Come back when you can buy.</p>
    `;
  });
}

initGate();
