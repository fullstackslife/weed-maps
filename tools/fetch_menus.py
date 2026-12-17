#!/usr/bin/env python3
"""Refresh js/data.js from the MA CCC license file and published Dutchie menus.

Prices are copied only from a menu response. Shops with no published menu stay
on the map with their license and address, and an empty menu.
"""

import json
import re
import time
import urllib.parse
import urllib.request
from datetime import datetime, timezone
from http.cookiejar import CookieJar
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "js" / "data.js"
CACHE = ROOT / "tools" / ".menu-cache.json"
CCC_URL = "https://masscannabiscontrol.com/resource/l_licenses_all_details_public.json"
DISP_HASH = "f90d4c2e329aa1eec905b04839e0ffa19c7d1df8f9b141c6adcccc19abe5c19f"
PRODUCT_HASH = "57f2b7b821bc592a91f174c608eb628e99c1918a3602cb673589c884b5adc9b8"
KEEP_TYPES = {
    "Flower": "Flower",
    "Pre-Rolls": "Pre-rolls",
    "Vaporizers": "Vapes",
    "Concentrate": "Concentrates",
    "Edible": "Edibles",
    "Tincture": "Tinctures",
    "Topicals": "Topicals",
}

OPENER = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))


def warmup():
    req = urllib.request.Request(
        "https://dutchie.com/dispensary/clear-sky-north-adams",
        headers={
            "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            "accept": "text/html,application/json",
            "accept-language": "en-US,en;q=0.9",
        },
    )
    try:
        with OPENER.open(req, timeout=30) as res:
            res.read(200)
            print("warmup", res.status, flush=True)
    except Exception as exc:
        print("warmup", exc, flush=True)
    time.sleep(1)


def fetch(url, operation, referer="https://dutchie.com/"):
    headers = {
        "content-type": "application/json",
        "apollo-require-preflight": "true",
        "x-apollo-operation-name": operation,
        "user-agent": "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "accept": "application/json",
        "accept-language": "en-US,en;q=0.9",
        "origin": "https://dutchie.com",
        "referer": referer,
    }
    last = None
    for attempt in range(8):
        try:
            req = urllib.request.Request(url, headers=headers)
            with OPENER.open(req, timeout=45) as res:
                return json.load(res)
        except Exception as exc:
            last = exc
            time.sleep(2 + attempt * 3)
    raise RuntimeError(f"{operation} failed: {last}")


def graphql(host_path, operation, variables, query_hash, referer):
    query = urllib.parse.urlencode({
        "operationName": operation,
        "variables": json.dumps(variables, separators=(",", ":")),
        "extensions": json.dumps({"persistedQuery": {"version": 1, "sha256Hash": query_hash}}, separators=(",", ":")),
    })
    return fetch(f"https://dutchie.com{host_path}?{query}", operation, referer)


def title_city(value):
    return " ".join(part.capitalize() for part in value.split())


def street_key(address, city):
    text = f"{address} {city}".upper()
    text = text.replace("STREET", "ST").replace("ROAD", "RD").replace("AVENUE", "AVE").replace("DRIVE", "DR")
    number = re.search(r"\d+", text)
    city_token = re.sub(r"[^A-Z]", "", (city or "").upper())
    return (number.group(0) if number else "", city_token)


def clock(value):
    match = re.match(r"(\d{1,2}):(\d{2})\s*(AM|PM)", value or "", re.I)
    if not match:
        return None
    hour = int(match.group(1)) % 12
    if match.group(3).upper() == "PM":
        hour += 12
    return hour * 60 + int(match.group(2))


def phone_tel(phone):
    digits = re.sub(r"\D", "", phone or "")
    if len(digits) == 10:
        return f"+1{digits}"
    if len(digits) == 11 and digits.startswith("1"):
        return f"+{digits}"
    return ""


def potency(value):
    if not isinstance(value, dict):
        return ""
    numbers = [n for n in (value.get("range") or []) if isinstance(n, (int, float)) and n > 0]
    if not numbers:
        return ""
    unit = value.get("unit") or ""
    shown = numbers[0] if len(numbers) == 1 else max(numbers)
    if unit == "PERCENTAGE":
        text = f"{shown:g}% THC" if shown >= 1 else f"{shown:.2f}% THC"
        return text
    if unit == "MILLIGRAMS":
        return f"{shown:g} mg THC"
    return ""


def grams_from(child, option):
    equivalent = (child or {}).get("standardEquivalent") or {}
    if equivalent.get("unit") == "g" and equivalent.get("value"):
        return float(equivalent["value"])
    label = (option or "").lower().replace(" ", "")
    named = {"1/8oz": 3.5, "1/4oz": 7, "1/2oz": 14, "1oz": 28, "oz": 28}
    if label in named:
        return named[label]
    match = re.search(r"(\d+(?:\.\d+)?)\s*g", option or "", re.I)
    return float(match.group(1)) if match else None


def staple_words(category, name, grams):
    words = []
    blob = f"{name} {category}".lower()
    if grams and abs(grams - 3.5) < 0.2:
        words.append("eighth")
    if "gummy" in blob or "gummies" in blob:
        words.append("gummies")
    if "rosin" in blob:
        words.append("rosin")
    if "cart" in blob or category == "Vapes":
        words.append("cart")
    if "pre-roll" in blob or "preroll" in blob or category == "Pre-rolls":
        words.append("pre-roll")
    return words


def items_from(product):
    raw_type = product.get("type") or product.get("Type") or (product.get("POSMetaData") or {}).get("canonicalCategory")
    category = KEEP_TYPES.get(raw_type)
    if not category:
        return []
    name = (product.get("Name") or "").strip()
    if not name:
        return []
    brand = (product.get("brandName") or "").strip()
    strain = product.get("strainType") or product.get("StrainType") or ""
    thc = potency(product.get("THCContent"))
    children = ((product.get("POSMetaData") or {}).get("children") or [])
    pricing = ((product.get("POSPricingData") or {}).get("recreational") or {})
    if not pricing.get("menuPrices") and not pricing.get("specialMenuPrices"):
        pricing = ((product.get("POSPricingData") or {}).get("medical") or pricing)
    specials = pricing.get("specialMenuPrices") or []
    shelves = pricing.get("menuPrices") or []
    rows = []
    if children:
        for index, child in enumerate(children):
            qty = child.get("quantityAvailable")
            if qty is not None and qty <= 0:
                continue
            option = child.get("option") or ""
            price = child.get("recPrice") if child.get("recPrice") not in (None, 0) else child.get("price")
            shelf = shelves[index] / 100 if index < len(shelves) and shelves[index] else price
            special = specials[index] / 100 if index < len(specials) and specials[index] else price
            if not price:
                continue
            pay = special if special and shelf and special < shelf - 0.009 else price
            rows.append((name, brand, category, strain, thc, option, grams_from(child, option), pay, shelf if shelf and pay < shelf - 0.009 else None))
    else:
        options = product.get("Options") or [""]
        prices = product.get("recPrices") or product.get("Prices") or []
        for index, option in enumerate(options):
            price = prices[index] if index < len(prices) else None
            if not price:
                continue
            rows.append((name, brand, category, strain, thc, option, grams_from(None, option), price, None))
    built = []
    for name, brand, category, strain, thc, option, grams, price, shelf in rows:
        bits = []
        if brand and brand.lower() not in name.lower():
            bits.append(brand)
        if strain:
            bits.append(str(strain))
        if grams:
            bits.append(f"{grams:g} g")
        elif option:
            bits.append(option)
        if thc:
            bits.append(thc)
        bits.extend(staple_words(category, name, grams))
        if shelf:
            bits.append(f"shelf ${shelf:g}")
        built.append({"cat": category, "name": name, "note": " · ".join(bits), "price": round(float(price), 2)})
    return built


def menu_from(products):
    groups = {}
    for product in products:
        for item in items_from(product):
            groups.setdefault(item.pop("cat"), []).append(item)
    order = ["Flower", "Pre-rolls", "Vapes", "Concentrates", "Edibles", "Tinctures", "Topicals"]
    return [{"cat": cat, "items": groups[cat]} for cat in order if groups.get(cat)]


def load_licenses():
    req = urllib.request.Request(CCC_URL, headers={"user-agent": "710-menu-refresh"})
    with urllib.request.urlopen(req, timeout=60) as res:
        raw = res.read().decode("utf-8-sig")
    rows = json.loads(raw)
    shops = []
    for row in rows:
        if row.get("LICENSE_STATUS") != "Active" or row.get("COMMENCE_OPS") != "Yes":
            continue
        if row.get("LICENSE_TYPE") not in ("Marijuana Retailer", "Medical Marijuana Treatment Center"):
            continue
        shops.append(row)
    return shops


def hours_from_week(block):
    names = {"Sunday": "Sun", "Monday": "Mon", "Tuesday": "Tue", "Wednesday": "Wed", "Thursday": "Thu", "Friday": "Fri", "Saturday": "Sat"}
    hours = {}
    for source, day in names.items():
        span = (block or {}).get(source) or {}
        if not span.get("active"):
            continue
        start = clock(span.get("start"))
        end = clock(span.get("end"))
        if start is None or end is None or start == end:
            continue
        hours[day] = [start, end]
    return hours


def near_dispensaries():
    data = graphql(
        "/graphql",
        "ConsumerDispensaries",
        {"dispensaryFilter": {"nearLat": 42.7009, "nearLng": -73.1087, "distance": 50}, "collectionChannel": "WEB"},
        DISP_HASH,
        "https://dutchie.com/",
    )
    rows = ((data.get("data") or {}).get("filteredDispensaries") or [])
    shops = []
    for row in rows:
        slug = row.get("cName") or ""
        name = re.sub(r"\s+", " ", (row.get("name") or "")).strip()
        blob = f"{slug} {name}".lower()
        if re.search(r"sandbox|demo|integrations lab", blob):
            continue
        location = row.get("location") or {}
        coords = (location.get("geometry") or {}).get("coordinates") or [None, None]
        if coords[0] is None or coords[1] is None:
            continue
        dist = miles_between(42.7009, -73.1087, coords[1], coords[0])
        if dist > 50:
            continue
        shops.append({
            "id": row.get("id"),
            "slug": slug,
            "name": name,
            "address": location.get("ln1") or "",
            "city": location.get("city") or "",
            "state": location.get("state") or "",
            "zip": location.get("zipcode") or "",
            "lat": coords[1],
            "lng": coords[0],
            "miles": dist,
            "phone": row.get("phone") or "",
            "rec": bool(row.get("recDispensary")),
            "med": bool(row.get("medicalDispensary")),
            "pickup": bool(row.get("offerPickup") or row.get("offerAnyPickupService")),
            "delivery": bool(row.get("offerDelivery")),
            "hours": hours_from_week(((row.get("hoursSettings") or {}).get("inStorePickup") or {}).get("effectiveHours")),
        })
    return shops


def miles_between(lat1, lng1, lat2, lng2):
    import math
    la1, lo1, la2, lo2 = map(math.radians, (lat1, lng1, lat2, lng2))
    a = math.sin((la2 - la1) / 2) ** 2 + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2
    return 3958.8 * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def choose_shops(rows):
    groups = {}
    for row in rows:
        number = re.search(r"\d+", row["address"] or "")
        key = (number.group(0) if number else row["slug"], (row["city"] or "").upper(), row["state"])
        groups.setdefault(key, []).append(row)
    chosen = []
    for group in groups.values():
        plain = [row for row in group if not re.search(r"delivery|pick up|pickup|truck|express", row["name"], re.I)]
        use = plain or group
        rec = next((row for row in use if row["rec"]), use[0])
        rec["med"] = any(row["med"] for row in use)
        rec["rec"] = any(row["rec"] for row in use) or not rec["med"]
        rec["pickup"] = any(row["pickup"] for row in use)
        rec["delivery"] = any(row["delivery"] for row in use)
        if not rec["hours"]:
            rec["hours"] = next((row["hours"] for row in use if row["hours"]), {})
        chosen.append(rec)
    chosen.sort(key=lambda row: row["miles"])
    return chosen


def load_cache():
    if CACHE.exists():
        return json.loads(CACHE.read_text())
    return {}


def save_cache(cache):
    CACHE.write_text(json.dumps(cache))


def products_for(dispensary_id, slug, pricing, cache):
    key = f"{slug}:{pricing}"
    if key in cache:
        print(f"  cache {key} {len(cache[key])} products", flush=True)
        return cache[key]
    products = []
    for page in range(12):
        data = graphql(
            "/api-2/graphql",
            "FilteredProducts",
            {
                "includeEnterpriseSpecials": False,
                "productsFilter": {
                    "productIds": [],
                    "dispensaryId": dispensary_id,
                    "pricingType": pricing,
                    "strainTypes": [],
                    "subcategories": [],
                    "Status": "Active",
                    "types": [],
                    "useCache": False,
                    "isDefaultSort": True,
                    "sortDirection": 1,
                    "bypassOnlineThresholds": False,
                    "ignoreQuantityThresholds": False,
                    "isKioskMenu": False,
                    "removeProductsBelowOptionThresholds": True,
                    "channel": "WEB",
                    "platformType": "ONLINE_MENU",
                    "preOrderType": None,
                },
                "page": page,
                "perPage": 100,
            },
            PRODUCT_HASH,
            f"https://dutchie.com/dispensary/{slug}/products",
        )
        batch = (((data.get("data") or {}).get("filteredProducts") or {}).get("products") or [])
        if batch and page == 0 and slug == "clear-sky-north-adams":
            sample = batch[0]
            print("  sample keys", [key for key in sample if "ype" in key or "rain" in key or "THC" in key or key in ("type", "Type")], flush=True)
            print("  sample type", sample.get("type"), sample.get("Type"), (sample.get("POSMetaData") or {}).get("canonicalCategory"), flush=True)
            print("  sample THC", sample.get("THCContent"), sample.get("strainType"), flush=True)
        products.extend(batch)
        print(f"  {slug} page {page}: {len(batch)}", flush=True)
        if len(batch) < 100:
            break
        time.sleep(0.8)
    cache[key] = products
    save_cache(cache)
    return products


def write_data(shops, read_at):
    city = {
        "name": "North Adams",
        "zip": "01247",
        "timezone": "America/New_York",
        "center": {"lat": 42.7009, "lng": -73.1087},
        "label": "ZIP 01247",
        "radiusMi": 50,
    }
    payload = (
        "export const CITY = "
        + json.dumps(city, indent=2)
        + ";\n\nexport const MENU_READ = "
        + json.dumps(read_at)
        + ";\n\nexport const SHOPS = "
        + json.dumps(shops, separators=(",", ":"))
        + ";\n"
    )
    OUT.write_text(payload)


def main():
    warmup()
    licenses = load_licenses()
    by_key = {}
    for row in licenses:
        key = street_key(row.get("ESTABLISHMENT_ADDRESS_1") or "", row.get("ESTABLISHMENT_CITY") or "")
        by_key.setdefault(key, []).append(row)
    print(f"CCC open storefronts: {len(licenses)}", flush=True)
    found = choose_shops(near_dispensaries())
    print(f"Dutchie shops within 50 miles: {len(found)}", flush=True)

    cache = load_cache()
    read_at = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    shops = []
    for index, hit in enumerate(found, start=1):
        city = title_city(hit["city"])
        address = title_city(hit["address"])
        state = hit["state"] or ""
        license_rows = by_key.get(street_key(hit["address"], hit["city"]), []) if state == "MA" else []
        license_number = next((row.get("LICENSE_NUMBER") for row in license_rows if row.get("LICENSE_TYPE") == "Marijuana Retailer"), None)
        if not license_number and license_rows:
            license_number = license_rows[0].get("LICENSE_NUMBER")
        legal = next((row.get("BUSINESS_NAME") for row in license_rows if row.get("LICENSE_NUMBER") == license_number), "")
        types = []
        if hit["rec"]:
            types.append("recreational")
        if hit["med"]:
            types.append("medical")
        services = []
        if hit["pickup"]:
            services.append("pickup")
        if hit["delivery"]:
            services.append("delivery")
        pricing = "rec" if "recreational" in types else "med"
        menu = []
        try:
            products = products_for(hit["id"], hit["slug"], pricing, cache)
            menu = menu_from(products)
            if not menu and hit["med"] and pricing == "rec":
                products = products_for(hit["id"], hit["slug"], "med", cache)
                menu = menu_from(products)
        except Exception as exc:
            print(f"  menu failed for {hit['slug']}: {exc}", flush=True)
            menu = []
        item_count = sum(len(group["items"]) for group in menu)
        print(f"[{index}/{len(found)}] {hit['name']}: {item_count} priced items, {hit['miles']:.1f} mi", flush=True)
        shops.append({
            "id": hit["slug"],
            "name": hit["name"],
            "neighborhood": city,
            "address": address,
            "city": f"{city}, {state} {hit['zip']}".strip(),
            "lat": hit["lat"],
            "lng": hit["lng"],
            "phone": hit["phone"],
            "tel": phone_tel(hit["phone"]),
            "types": types or ["recreational"],
            "services": services,
            "hours": hit["hours"],
            "deal": None,
            "blurb": "",
            "license": license_number,
            "legalName": legal,
            "state": state,
            "miles": round(hit["miles"], 1),
            "menuUrl": f"https://dutchie.com/dispensary/{hit['slug']}",
            "menuRead": read_at if menu else None,
            "menu": menu,
        })
        if index % 8 == 0:
            write_data(shops, read_at)
            print(f"checkpoint {len(shops)} shops", flush=True)
    write_data(shops, read_at)
    print(f"wrote {OUT} shops={len(shops)} at {read_at}", flush=True)


if __name__ == "__main__":
    main()
