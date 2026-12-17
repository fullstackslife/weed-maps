# 710

Denver dispensary finder at [710.wtf](https://710.wtf). A list, a price, and a map.

Shops, hours, prices, and reviews are sample data. This is not a retailer.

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

## Data

`js/data.js` holds the city and the shops. Hours are minutes from midnight in `America/Denver`. A close time earlier than the open time means the shop stays open past midnight.

Icons are Ultimate Regular by [Streamline](https://www.streamlinehq.com/icons/streamline-regular). `js/denver.js` is a simplified extract of Denver streets, parks, and water from the US Census TIGER/Line files, baked in once. The page draws that file itself. Nothing here calls an outside service.
