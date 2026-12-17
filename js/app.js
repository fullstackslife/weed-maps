import { CITY, SHOPS } from "./data.js";
import { GEO } from "./region.js";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const COS = Math.cos((42.7 * Math.PI) / 180);
const WEST0 = -73.28;
const NORTH0 = 42.78;
const LOC_RADIUS_MI = 55;

const PLACES = [
  ["North Adams", 42.701, -73.109],
  ["Williamstown", 42.713, -73.205],
  ["Adams", 42.625, -73.119],
  ["Cheshire", 42.562, -73.163],
  ["Lanesborough", 42.517, -73.228],
  ["Pittsfield", 42.454, -73.246],
];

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
  return shop.hours[day] || null;
}

function isOpen(shop, now = localNow()) {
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

function minPrice(shop) {
  return Math.min(...shop.menu.flatMap((group) => group.items.map((item) => item.price)));
}

function openCount(shops) {
  const now = localNow();
  return shops.filter((shop) => isOpen(shop, now)).length;
}

function chipMatch(shop) {
  if (state.filters.has("open") && !isOpen(shop)) return false;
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
  if (state.sort === "rating") list.sort((a, b) => b.rating - a.rating || a.name.localeCompare(b.name));
  else if (state.sort === "name") list.sort((a, b) => a.name.localeCompare(b.name));
  else if (state.sort === "price") list.sort((a, b) => minPrice(a) - minPrice(b) || miles(origin, a) - miles(origin, b));
  else list.sort((a, b) => miles(origin, a) - miles(origin, b));
  return list;
}

function priceHits() {
  const query = state.query.trim().toLowerCase();
  if (query.length < 2) return [];
  const hits = [];
  for (const shop of SHOPS) {
    if (!chipMatch(shop)) continue;
    const wanted = Object.entries(categories).filter(([key]) => state.filters.has(key)).map(([, label]) => label);
    for (const group of shop.menu) {
      if (wanted.length && !wanted.includes(group.cat)) continue;
      for (const item of group.items) {
        const blob = `${item.name} ${item.note} ${group.cat}`.toLowerCase();
        if (!blob.includes(query)) continue;
        hits.push({ shop, item, cat: group.cat });
      }
    }
  }
  hits.sort((a, b) => a.item.price - b.item.price || miles(state.origin, a.shop) - miles(state.origin, b.shop));
  return hits;
}

function activePane(hits) {
  if (!hits.length || state.pane === "shops") return "shops";
  return "prices";
}

function rangeLine(shop) {
  return shop.menu.slice(0, 3).map((group) => {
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
        <option value="rating" ${state.sort === "rating" ? "selected" : ""}>Top rated</option>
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
  $("cards").innerHTML = hits.map((hit) => {
    const shopStatus = status(hit.shop, now);
    return `
      <li>
        <button class="hit" type="button" data-id="${hit.shop.id}" data-cat="${escapeHtml(hit.cat)}" data-name="${escapeHtml(hit.item.name)}">
          <span class="hit-price">${money(hit.item.price)}</span>
          <span class="hit-main">
            <span class="hit-name">${escapeHtml(hit.item.name)} <span class="note">${escapeHtml(hit.item.note)}</span></span>
            <span class="hit-shop">${escapeHtml(hit.shop.name)} · ${escapeHtml(hit.shop.neighborhood)} · ${formatMiles(miles(state.origin, hit.shop))} · ${shopStatus.label}</span>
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
    return `
      <li>
        <button class="card ${shop.id === state.selected ? "is-selected" : ""}" type="button" data-id="${shop.id}">
          <div class="card-top">
            <h2>${escapeHtml(shop.name)}</h2>
            <span class="price-floor">from ${money(floor)}</span>
            <span class="miles">${formatMiles(miles(state.origin, shop))}</span>
          </div>
          <p class="meta">
            <span class="rate"><span class="icon icon-star" aria-hidden="true"></span>${shop.rating.toFixed(1)}</span>
            <span>${shop.reviews}</span>
            <span class="${shopStatus.open ? "open" : "closed"}">${shopStatus.label}</span>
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
  const showSwitch = state.query.trim().length >= 2 && hits.length > 0;
  $("pane").innerHTML = showSwitch ? `
    <button type="button" data-pane="prices" aria-pressed="${pane === "prices"}">Prices ${hits.length}</button>
    <button type="button" data-pane="shops" aria-pressed="${pane === "shops"}">Shops ${shops.length}</button>
  ` : "";
  if (pane === "prices") renderPrices(hits);
  else renderShops(shops);
  return pane;
}

function hoursTable(shop) {
  return DAYS.map((day) => {
    const span = spanFor(shop, day);
    const label = span ? `${formatTime(span[0])} – ${formatTime(span[1])}` : "Closed";
    return `<div class="menu-row"><span>${day}</span><span>${label}</span></div>`;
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
    document.title = "710 — North Adams shops";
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
        <span class="${shopStatus.open ? "open" : "closed"}">${shopStatus.label}</span>
        <span>${escapeHtml(shopStatus.detail)}</span>
      </p>
      <p class="rating-line"><span class="rate"><span class="icon icon-star" aria-hidden="true"></span>${shop.rating.toFixed(1)}</span> ${shop.reviews} reviews</p>
      <div class="actions">
        <button type="button" id="copy-address">Copy address</button>
        <a class="ghost" href="tel:${shop.tel}">${escapeHtml(shop.phone)}</a>
      </div>
      <ul class="facts">
        <li><span class="icon icon-pin" aria-hidden="true"></span> ${escapeHtml(shop.address)}<br>${escapeHtml(shop.city)}</li>
        ${shop.services.includes("pickup") ? `<li><span class="icon icon-bag" aria-hidden="true"></span> Pickup</li>` : ""}
        ${shop.services.includes("delivery") ? `<li><span class="icon icon-truck" aria-hidden="true"></span> Delivery</li>` : ""}
      </ul>
      ${shop.deal ? `<div class="deal-box">${escapeHtml(shop.deal)}</div>` : ""}
      <p class="blurb">${escapeHtml(shop.blurb)}</p>
      <div class="tabs">
        ${cats.map((cat) => `<button type="button" data-cat="${escapeHtml(cat)}" aria-pressed="${cat === state.cat}">${escapeHtml(cat)}</button>`).join("")}
      </div>
      <section class="menu">
        ${menu}
        <h3>Hours</h3>
        <div class="hours">${hoursTable(shop)}</div>
      </section>
      <p class="menu-note">Sample shelf prices. Verify MA CCC license at the door. Not a place to order.</p>
    </div>
  `;
  if (state.highlight) panel.querySelector(".is-hit")?.scrollIntoView({ block: "nearest" });
}

const mapState = { frame: null, built: false };

function svgSize() {
  const rect = $("map").getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return null;
  return { w: rect.width, h: rect.height };
}

function worldXY(lat, lng) {
  return [(lng - WEST0) * COS, NORTH0 - lat];
}

function frameFor(points, w, h) {
  const spots = points.length ? points : [CITY.center];
  const lats = spots.map((point) => point.lat);
  const lngs = spots.map((point) => point.lng);
  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  const cos = Math.cos((midLat * Math.PI) / 180);
  let latSpan = Math.max(0.05, (Math.max(...lats) - Math.min(...lats)) * 1.7);
  let lngSpan = (latSpan * (w / h)) / cos;
  const needLng = Math.max(0.06, (Math.max(...lngs) - Math.min(...lngs)) * 1.7);
  if (lngSpan < needLng) {
    lngSpan = needLng;
    latSpan = lngSpan * cos * (h / w);
  }
  return {
    north: midLat + latSpan / 2,
    south: midLat - latSpan / 2,
    west: midLng - lngSpan / 2,
    east: midLng + lngSpan / 2,
  };
}

function clampFrame(frame) {
  const midLat = (frame.north + frame.south) / 2;
  const midLng = (frame.east + frame.west) / 2;
  let latSpan = Math.min(0.45, Math.max(0.012, frame.north - frame.south));
  let lngSpan = Math.min(0.6, Math.max(0.012, frame.east - frame.west));
  return {
    north: midLat + latSpan / 2,
    south: midLat - latSpan / 2,
    west: midLng - lngSpan / 2,
    east: midLng + lngSpan / 2,
  };
}

function zoomFrame(frame, factor, x, y) {
  const latSpan = (frame.north - frame.south) * factor;
  const lngSpan = (frame.east - frame.west) * factor;
  const lat = frame.north - y * (frame.north - frame.south);
  const lng = frame.west + x * (frame.east - frame.west);
  return clampFrame({
    north: lat + y * latSpan,
    south: lat - (1 - y) * latSpan,
    west: lng - x * lngSpan,
    east: lng + (1 - x) * lngSpan,
  });
}

function panFrame(frame, dx, dy, w, h) {
  const dLng = (-dx / w) * (frame.east - frame.west);
  const dLat = (dy / h) * (frame.north - frame.south);
  return {
    north: frame.north + dLat,
    south: frame.south + dLat,
    west: frame.west + dLng,
    east: frame.east + dLng,
  };
}

function screenXY(lat, lng, frame, w, h) {
  const [x, y] = worldXY(lat, lng);
  const [x0, y0] = worldXY(frame.north, frame.west);
  const [x1, y1] = worldXY(frame.south, frame.east);
  return [((x - x0) / (x1 - x0)) * w, ((y - y0) / (y1 - y0)) * h];
}

function worldPoints(packed) {
  let out = "";
  for (const pair of packed.split(" ")) {
    const split = pair.indexOf(",");
    const lng = Number(pair.slice(0, split));
    const lat = Number(pair.slice(split + 1));
    const [x, y] = worldXY(lat, lng);
    out += `${x.toFixed(6)},${y.toFixed(6)} `;
  }
  return out.trim();
}

function poly(lines, cls, close) {
  const tag = close ? "polygon" : "polyline";
  return lines.map((packed) => `<${tag} class="${cls}" points="${worldPoints(packed)}"></${tag}>`).join("");
}

function buildBasemap() {
  if (mapState.built) return;
  $("basemap").innerHTML = [
    poly(GEO.park || [], "park", true),
    poly(GEO.lake || [], "lake", true),
    poly(GEO.river || [], "river", false),
    poly(GEO.e || [], "road-e", false),
    poly(GEO.d || [], "road-d", false),
    poly(GEO.c || [], "case-c", false),
    poly(GEO.b || [], "case-b", false),
    poly(GEO.a || [], "case-a", false),
    poly(GEO.c || [], "road-c", false),
    poly(GEO.b || [], "road-b", false),
    poly(GEO.a || [], "road-a", false),
  ].join("");
  mapState.built = true;
}

function renderMap(shops, hits) {
  const size = svgSize();
  if (!size) return;
  const { w, h } = size;
  if (!mapState.frame) mapState.frame = frameFor(shops.length ? shops : SHOPS, w, h);
  buildBasemap();
  const frame = mapState.frame;
  const box = (() => {
    const [x0, y0] = worldXY(frame.north, frame.west);
    const [x1, y1] = worldXY(frame.south, frame.east);
    return `${x0} ${y0} ${x1 - x0} ${y1 - y0}`;
  })();
  $("basemap").setAttribute("viewBox", box);
  const pinsSvg = $("map");
  pinsSvg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  const cheapest = new Map();
  for (const hit of hits) {
    const prev = cheapest.get(hit.shop.id);
    if (prev == null || hit.item.price < prev) cheapest.set(hit.shop.id, hit.item.price);
  }
  const showPlaces = frame.north - frame.south > 0.045;
  const places = showPlaces ? PLACES.map(([name, lat, lng]) => {
    const [x, y] = screenXY(lat, lng, frame, w, h);
    return `<text class="map-place" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escapeHtml(name)}</text>`;
  }).join("") : "";
  const pins = shops.map((shop) => {
    const [x, y] = screenXY(shop.lat, shop.lng, frame, w, h);
    const active = shop.id === state.selected;
    const price = cheapest.get(shop.id);
    return `
      <g class="map-pin${active ? " is-active" : ""}" data-id="${shop.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
        <circle class="mark" r="${active ? 8 : 6}"></circle>
        ${price != null ? `<text class="map-price" x="12" y="-2">${money(price)}</text>` : ""}
        <text class="map-name" x="12" y="${price != null ? 12 : 4}">${escapeHtml(shop.name)}</text>
      </g>`;
  }).join("");
  const you = state.located && miles(CITY.center, state.origin) < LOC_RADIUS_MI
    ? (() => {
      const [x, y] = screenXY(state.origin.lat, state.origin.lng, frame, w, h);
      return `<circle class="map-you" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"></circle>`;
    })()
    : "";
  pinsSvg.innerHTML = `${places}${you}${pins}`;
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
  if (state.refit) {
    const size = svgSize();
    if (size) {
      const spots = mapped.length ? mapped : SHOPS;
      const extra = state.located && miles(CITY.center, state.origin) < LOC_RADIUS_MI ? [...spots, state.origin] : spots;
      mapState.frame = frameFor(extra, size.w, size.h);
    }
    state.refit = false;
  }
  renderDetail();
  renderMap(mapped, pane === "prices" ? hits : []);
}

function ensureVisible(shop) {
  const frame = mapState.frame;
  if (!frame || !shop) return;
  const padLat = (frame.north - frame.south) * 0.18;
  const padLng = (frame.east - frame.west) * 0.18;
  if (shop.lat > frame.south + padLat && shop.lat < frame.north - padLat && shop.lng > frame.west + padLng && shop.lng < frame.east - padLng) return;
  const latSpan = frame.north - frame.south;
  const lngSpan = frame.east - frame.west;
  mapState.frame = {
    north: shop.lat + latSpan / 2,
    south: shop.lat - latSpan / 2,
    west: shop.lng - lngSpan / 2,
    east: shop.lng + lngSpan / 2,
  };
}

function select(id, extra = {}) {
  state.selected = id || "";
  state.cat = extra.cat || "All";
  state.highlight = extra.name || "";
  const next = state.selected ? `#${state.selected}` : location.pathname + location.search;
  if (extra.push !== false) history.pushState({ id: state.selected }, "", next);
  const shop = SHOPS.find((item) => item.id === state.selected);
  ensureVisible(shop);
  render();
  if (state.selected && !extra.name) {
    document.querySelector(`.card[data-id="${CSS.escape(state.selected)}"]`)?.scrollIntoView({ block: "nearest" });
  }
}

function clearSearch() {
  state.query = "";
  state.filters.clear();
  state.pane = "auto";
  state.refit = true;
  $("q").value = "";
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
  $("q").addEventListener("input", (event) => {
    state.query = event.target.value;
    state.pane = "auto";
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
  $("pane").addEventListener("click", (event) => {
    const button = event.target.closest("[data-pane]");
    if (!button) return;
    state.pane = button.dataset.pane;
    state.refit = true;
    render();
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
    state.selected = location.hash.replace("#", "");
    state.cat = "All";
    state.highlight = "";
    render();
  });
  const svg = $("map");
  let drag = null;
  svg.addEventListener("pointerdown", (event) => {
    drag = {
      x: event.clientX,
      y: event.clientY,
      pin: event.target.closest("[data-id]")?.dataset.id || "",
      moved: false,
    };
    svg.setPointerCapture(event.pointerId);
  });
  svg.addEventListener("pointermove", (event) => {
    if (!drag || !mapState.frame) return;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) < 4) return;
    drag.moved = true;
    const rect = svg.getBoundingClientRect();
    mapState.frame = panFrame(mapState.frame, dx, dy, rect.width, rect.height);
    drag.x = event.clientX;
    drag.y = event.clientY;
    const hits = priceHits();
    const pane = activePane(hits);
    const mapped = shopsForMap(pane, hits, visibleShops());
    renderMap(mapped, pane === "prices" ? hits : []);
  });
  svg.addEventListener("pointerup", () => {
    if (drag && !drag.moved && drag.pin) select(drag.pin);
    drag = null;
  });
  svg.addEventListener("wheel", (event) => {
    if (!mapState.frame) return;
    event.preventDefault();
    const rect = svg.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    mapState.frame = zoomFrame(mapState.frame, event.deltaY > 0 ? 1.18 : 0.84, x, y);
    const hits = priceHits();
    const pane = activePane(hits);
    renderMap(shopsForMap(pane, hits, visibleShops()), pane === "prices" ? hits : []);
  }, { passive: false });
  $("zoom-in").addEventListener("click", () => {
    if (!mapState.frame) return;
    mapState.frame = zoomFrame(mapState.frame, 0.75, 0.5, 0.5);
    const hits = priceHits();
    const pane = activePane(hits);
    renderMap(shopsForMap(pane, hits, visibleShops()), pane === "prices" ? hits : []);
  });
  $("zoom-out").addEventListener("click", () => {
    if (!mapState.frame) return;
    mapState.frame = zoomFrame(mapState.frame, 1.33, 0.5, 0.5);
    const hits = priceHits();
    const pane = activePane(hits);
    renderMap(shopsForMap(pane, hits, visibleShops()), pane === "prices" ? hits : []);
  });
  window.addEventListener("resize", () => {
    const hits = priceHits();
    const pane = activePane(hits);
    renderMap(shopsForMap(pane, hits, visibleShops()), pane === "prices" ? hits : []);
  });
}

function setMapView(on) {
  document.body.classList.toggle("view-map", on);
  $("view-toggle").textContent = on ? "List" : "Map";
  if (on) requestAnimationFrame(() => {
    const hits = priceHits();
    const pane = activePane(hits);
    if (!mapState.frame) state.refit = true;
    const mapped = shopsForMap(pane, hits, visibleShops());
    if (state.refit) {
      const size = svgSize();
      if (size) mapState.frame = frameFor(mapped.length ? mapped : SHOPS, size.w, size.h);
      state.refit = false;
    }
    renderMap(mapped, pane === "prices" ? hits : []);
  });
}

function enter() {
  document.documentElement.classList.add("aged");
  sessionStorage.setItem("710-age", "yes");
  $("gate")?.remove();
  if (!SHOPS.some((shop) => shop.id === state.selected)) state.selected = "";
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
