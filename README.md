# 710

Northern Berkshires dispensary finder at [710.wtf](https://710.wtf). Compare shelf prices around **ZIP 01247** (North Adams, MA) on one self-drawn map — no tile servers.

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

Open `http://localhost:4173`, pass the age gate, and search for products (e.g. `gummies`) to switch between **Prices** and **Shops** panes.

## Data & map

- `js/data.js` — city anchor (01247 / `America/New_York`) and sample shops.
- `js/region.js` — simplified Berkshire County streets, parks, and water from US Census TIGER/Line, baked offline.
- Hours in shop records are minutes from midnight in `America/New_York`. A close time earlier than open means the shop stays open past midnight.

### Rebuild the basemap

```bash
python3 tools/build_tiger.py
```

Optional Overpass fallback (requires network):

```bash
python3 tools/build_map.py
```

Icons are Ultimate Regular by [Streamline](https://www.streamlinehq.com/icons/streamline-regular). The site does not call third-party map or menu APIs at runtime.