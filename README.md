# 710

Northern Berkshires dispensary finder at [710.wtf](https://710.wtf). Compare shelf prices around **ZIP 01247** (North Adams, MA) on an [OpenStreetMap](https://www.openstreetmap.org/copyright) basemap.

Shops, hours, prices, and reviews are **sample data**. This is not a retailer. Verify licenses with the [Massachusetts Cannabis Control Commission](https://www.mass.gov/orgs/cannabis-control-commission) before you visit.

## Pages

GitHub Pages serves `main`. The custom domain is `710.wtf`.

At the DNS host, point the apex at GitHub (DNS only, not proxied):

```
A     710.wtf    185.199.108.153
A     710.wtf    185.199.109.153
A     710.wtf    185.199.110.153
A     710.wtf    185.199.111.153
CNAME www        fullstackslife.github.io
```

## Local

```bash
python -m http.server 4173
```

Open `http://localhost:4173`, pass the age gate, and use a compare chip or search (e.g. `gummies`) to switch between **Prices** and **Shops**. A comparison can be shared as `?q=gummies`.

## Data & map

- `js/data.js` — city anchor (01247 / `America/New_York`) and sample shops.
- Map: [Leaflet](https://leafletjs.com/) + OpenStreetMap raster tiles (`tile.openstreetmap.de`). **No map API key** — only the usual OSM attribution on the map. For heavy traffic, follow the [OSM tile usage policy](https://operations.osmfoundation.org/policies/tiles/) or point Leaflet at another open tile host.
- Hours in shop records are minutes from midnight in `America/New_York`. A close time earlier than open means the shop stays open past midnight.

Icons are Ultimate Regular by [Streamline](https://www.streamlinehq.com/icons/streamline-regular). Optional offline geometry bakers remain under `tools/` (not used by the site).
