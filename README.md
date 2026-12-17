# Grove

A quiet dispensary finder for Denver. Search, filter by what is open, and read a short menu without a pile of ads.

The shops, hours, prices, and reviews are sample data. Nothing on the site is a real listing or a place to order.

## Hosting

This repo is a static site. GitHub Pages serves it from the `main` branch.

https://fullstackslife.github.io/weed-maps/

## Run locally

```bash
python -m http.server 4173
```

Open http://localhost:4173. The age check is stored for the browser tab session.

## Swap the city

`js/data.js` holds `CITY` and `SHOPS`. Hours are minutes from midnight in `America/Denver`. A closing time earlier than the opening time means the shop stays open past midnight.

## Credits

Map tiles by CARTO, data by OpenStreetMap. Icons are Ultimate Regular by [Streamline](https://www.streamlinehq.com/icons/streamline-regular).
