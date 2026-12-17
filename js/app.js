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
  const place = state.located ? "from you" : state.originLabel;
  $("count").textContent = `${shops.length} shop${shops.length === 1 ? "" : "s"}`;
  $("origin").textContent = place;
  if (!shops.length) {
    $("cards").innerHTML = `
      <li class="empty">
        <p>Nothing matches.</p>
        <button type="button" id="clear">Clear</button>
      </li>`;
    return;
  }
  const now = denverNow();
  $("cards").innerHTML = shops.map((shop) => {
    const shopStatus = status(shop, now);
    const distance = formatMiles(miles(state.origin, shop));
    const item = previewItems(shop)[0];
    const flags = [
      shop.types.includes("medical") && !shop.types.includes("recreational") ? "Medical" : "",
      shop.services.includes("delivery") ? "Delivers" : "",
    ].filter(Boolean);
    return `
      <li>
        <button class="card ${shop.id === state.selected ? "is-selected" : ""}" type="button" data-id="${shop.id}">
          <div class="row-top">
            <h2>${escapeHtml(shop.name)}</h2>
            <span class="miles">${distance}</span>
          </div>
          <p class="sub">
            <span class="${shopStatus.open ? "open" : "closed"}">${shopStatus.label}</span>
            · ${escapeHtml(shopStatus.detail)}
            · ${escapeHtml(shop.neighborhood)}
            ${flags.length ? `· ${flags.join(" · ")}` : ""}
          </p>
          <div class="sku">
            <span>${escapeHtml(item.name)} <span class="note">${escapeHtml(item.note)}</span></span>
            <span class="price">${money(item.price)}</span>
          </div>
          ${shop.deal ? `<p class="deal"><i></i>${escapeHtml(shop.deal)}</p>` : ""}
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
    document.title = "710 — Denver shops";
    return;
  }
  const shopStatus = status(shop);
  document.title = `${shop.name} — 710`;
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
      <p class="rating-line">${shop.rating.toFixed(1)} · ${shop.reviews} reviews</p>
      <div class="actions">
        <button type="button" id="copy-address">Copy address</button>
        <a class="ghost" href="tel:${shop.tel}">${escapeHtml(shop.phone)}</a>
      </div>
      <ul class="facts">
        <li><span class="icon icon-pin" aria-hidden="true"></span> ${escapeHtml(shop.address)}<br>${escapeHtml(shop.city)}</li>
        ${serviceBits}
      </ul>
      ${shop.deal ? `<div class="deal-box">${escapeHtml(shop.deal)}</div>` : ""}
      <p class="blurb">${escapeHtml(shop.blurb)}</p>
      <section class="menu">
        ${menu}
        <h3>Hours</h3>
        ${hoursTable(shop)}
      </section>
    </div>
  `;
}

const RIVER = [
  [39.80, -105.022], [39.775, -105.012], [39.758, -104.999], [39.742, -105.002],
  [39.722, -105.012], [39.70, -105.016], [39.678, -105.004],
];
const ROADS = [
  [[39.80, -105.002], [39.77, -104.997], [39.74, -104.995], [39.70, -104.990], [39.67, -104.988]],
  [[39.785, -105.07], [39.778, -104.93]],
];
const STREETS = [
  [[39.740, -105.07], [39.740, -104.93]],
  [[39.725, -105.07], [39.725, -104.93]],
  [[39.711, -105.07], [39.711, -104.93]],
  [[39.678, -105.07], [39.678, -104.93]],
  [[39.80, -104.987], [39.67, -104.987]],
  [[39.80, -105.025], [39.67, -105.025]],
  [[39.80, -105.053], [39.67, -105.053]],
  [[39.80, -104.940], [39.67, -104.940]],
  [[39.754, -105.016], [39.748, -105.004], [39.735, -104.990], [39.720, -104.976]],
];
const PLACES = [
  ["RiNo", 39.769, -104.978],
  ["LoDo", 39.756, -105.004],
  ["Five Points", 39.760, -104.972],
  ["Capitol Hill", 39.731, -104.974],
  ["Highland", 39.766, -105.018],
  ["Berkeley", 39.778, -105.044],
  ["Sloan's Lake", 39.751, -105.050],
  ["Cherry Creek", 39.716, -104.950],
  ["Congress Park", 39.737, -104.945],
  ["Wash Park", 39.698, -104.966],
  ["Baker", 39.718, -104.998],
  ["S Broadway", 39.688, -104.982],
];

const mapState = { frame: null };

function svgSize() {
  const rect = $("map").getBoundingClientRect();
  if (rect.width < 20 || rect.height < 20) return { w: 800, h: 900, fallback: true };
  return { w: rect.width, h: rect.height, fallback: false };
}

function frameFor(points, w, h) {
  const spots = points.length ? points : [CITY.center];
  const lats = spots.map((point) => point.lat);
  const lngs = spots.map((point) => point.lng);
  const midLat = (Math.max(...lats) + Math.min(...lats)) / 2;
  const midLng = (Math.max(...lngs) + Math.min(...lngs)) / 2;
  const cos = Math.cos((midLat * Math.PI) / 180);
  let latSpan = Math.max(0.045, (Math.max(...lats) - Math.min(...lats)) * 1.8);
  let lngSpan = (latSpan * (w / h)) / cos;
  const needLng = Math.max(0.05, (Math.max(...lngs) - Math.min(...lngs)) * 1.8);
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

function project(lat, lng, frame, w, h) {
  return [
    ((lng - frame.west) / (frame.east - frame.west)) * w,
    ((frame.north - lat) / (frame.north - frame.south)) * h,
  ];
}

function pathOf(points, frame, w, h) {
  return points.map(([lat, lng]) => project(lat, lng, frame, w, h).map((n) => n.toFixed(1)).join(",")).join(" ");
}

function clampFrame(frame) {
  const midLat = (frame.north + frame.south) / 2;
  const midLng = (frame.east + frame.west) / 2;
  let latSpan = frame.north - frame.south;
  let lngSpan = frame.east - frame.west;
  latSpan = Math.min(0.5, Math.max(0.02, latSpan));
  lngSpan = Math.min(0.7, Math.max(0.02, lngSpan));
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

function renderMap(shops) {
  const svg = $("map");
  const { w, h } = svgSize();
  if (!mapState.frame) mapState.frame = frameFor(shops.length ? shops : SHOPS, w, h);
  const frame = mapState.frame;
  svg.setAttribute("viewBox", `0 0 ${w.toFixed(1)} ${h.toFixed(1)}`);
  const grid = [];
  for (let lat = Math.ceil(frame.south * 50) / 50; lat < frame.north; lat += 0.02) {
    grid.push([[lat, frame.west], [lat, frame.east]]);
  }
  for (let lng = Math.ceil(frame.west * 50) / 50; lng < frame.east; lng += 0.02) {
    grid.push([[frame.south, lng], [frame.north, lng]]);
  }
  const pins = shops.map((shop) => {
    const [x, y] = project(shop.lat, shop.lng, frame, w, h);
    const active = shop.id === state.selected;
    const size = active ? 14 : 10;
    return `
      <g class="map-pin${active ? " is-active" : ""}" data-id="${shop.id}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
        <rect x="-16" y="-16" width="32" height="32" fill="transparent"></rect>
        <rect class="mark" x="${-size / 2}" y="${-size / 2}" width="${size}" height="${size}"></rect>
        <text class="map-name" x="12" y="4">${escapeHtml(shop.name)}</text>
      </g>`;
  }).join("");
  const you = state.located && miles(CITY.center, state.origin) < 40
    ? (() => {
      const [x, y] = project(state.origin.lat, state.origin.lng, frame, w, h);
      return `<circle class="map-you" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6"></circle>`;
    })()
    : "";
  svg.innerHTML = `
    <rect width="${w}" height="${h}" fill="#e4e1d8"></rect>
    ${grid.map((line) => `<polyline class="map-grid" points="${pathOf(line, frame, w, h)}"></polyline>`).join("")}
    <polyline class="map-river" points="${pathOf(RIVER, frame, w, h)}"></polyline>
    ${ROADS.map((line) => `<polyline class="map-road" points="${pathOf(line, frame, w, h)}"></polyline>`).join("")}
    ${STREETS.map((line) => `<polyline class="map-street" points="${pathOf(line, frame, w, h)}"></polyline>`).join("")}
    ${PLACES.map(([name, lat, lng]) => {
      const [x, y] = project(lat, lng, frame, w, h);
      return `<text class="map-place" x="${x.toFixed(1)}" y="${y.toFixed(1)}">${escapeHtml(name)}</text>`;
    }).join("")}
    ${you}
    ${pins}
  `;
}

function render() {
  const shops = visibleShops();
  if (state.selected && !shops.some((shop) => shop.id === state.selected)) state.selected = "";
  if (state.refit) {
    const { w, h } = svgSize();
    const spots = shops.length ? shops : SHOPS;
    mapState.frame = frameFor(state.located && miles(CITY.center, state.origin) < 40 ? [...spots, state.origin] : spots, w, h);
    state.refit = false;
  }
  renderList(shops);
  renderDetail();
  renderMap(shops);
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
  $("detail").addEventListener("click", async (event) => {
    if (event.target.closest("#close-detail")) select("");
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
    renderMap(visibleShops());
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
    mapState.frame = zoomFrame(mapState.frame, event.deltaY > 0 ? 1.16 : 0.86, x, y);
    renderMap(visibleShops());
  }, { passive: false });
  $("zoom-in").addEventListener("click", () => {
    if (!mapState.frame) return;
    mapState.frame = zoomFrame(mapState.frame, 0.8, 0.5, 0.5);
    renderMap(visibleShops());
  });
  $("zoom-out").addEventListener("click", () => {
    if (!mapState.frame) return;
    mapState.frame = zoomFrame(mapState.frame, 1.25, 0.5, 0.5);
    renderMap(visibleShops());
  });
  window.addEventListener("resize", () => renderMap(visibleShops()));
}

function setMapView(on) {
  document.body.classList.toggle("view-map", on);
  $("view-toggle").innerHTML = on
    ? `<span class="icon icon-shop" aria-hidden="true"></span> List`
    : `<span class="icon icon-pin" aria-hidden="true"></span> Map`;
  if (on) requestAnimationFrame(() => renderMap(visibleShops()));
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
