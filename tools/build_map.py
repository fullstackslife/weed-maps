"""One-time Berkshires street geometry fetch. Not used by the website."""
import json
import urllib.parse
import urllib.request
from pathlib import Path

BBOX = "(42.52,-73.28,42.78,-72.98)"
QUERY = f"""
[out:json][timeout:90];
(
  way["highway"~"^(motorway|trunk|primary|secondary|tertiary|residential|unclassified)(_link)?$"]{BBOX};
  way["waterway"~"^(river|canal)$"]{BBOX};
  way["natural"="water"]{BBOX};
  way["leisure"="park"]{BBOX};
  relation["leisure"="park"]{BBOX};
);
out geom;
""".strip()

ENDPOINTS = [
    "https://overpass-api.de/api/interpreter",
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.openstreetmap.fr/api/interpreter",
]


def fetch():
    body = urllib.parse.urlencode({"data": QUERY}).encode()
    last = None
    for url in ENDPOINTS:
        req = urllib.request.Request(
            url,
            data=body,
            headers={
                "User-Agent": "710-map-build/1.0 (static map bake for 710.wtf)",
                "Accept": "application/json",
                "Content-Type": "application/x-www-form-urlencoded",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=120) as res:
                raw = res.read()
                print(url, res.status, len(raw))
                return json.loads(raw)
        except Exception as exc:
            last = exc
            detail = getattr(exc, "read", lambda: b"")()
            print(url, type(exc).__name__, exc)
            if detail:
                print(detail[:240])
    raise SystemExit(last)


def dist2(a, b):
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


def rdp(points, tol):
    if len(points) < 3:
        return points
    tol2 = tol * tol
    start, end = points[0], points[-1]
    dx, dy = end[0] - start[0], end[1] - start[1]
    mag = dx * dx + dy * dy
    far, idx = 0, 0
    for i, point in enumerate(points[1:-1], 1):
        if mag == 0:
            d = dist2(point, start)
        else:
            t = ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / mag
            t = max(0, min(1, t))
            proj = (start[0] + t * dx, start[1] + t * dy)
            d = dist2(point, proj)
        if d > far:
            far, idx = d, i
    if far <= tol2:
        return [start, end]
    return rdp(points[: idx + 1], tol)[:-1] + rdp(points[idx:], tol)


def ring(coords):
    if len(coords) < 4:
        return False
    return dist2(coords[0], coords[-1]) < 1e-8


def pack(points, places):
    return " ".join(f"{lng:.{places}f},{lat:.{places}f}" for lng, lat in points)


HIGHWAY = {
    "motorway": "a",
    "motorway_link": "a",
    "trunk": "a",
    "trunk_link": "a",
    "primary": "b",
    "primary_link": "b",
    "secondary": "c",
    "secondary_link": "c",
    "tertiary": "d",
    "tertiary_link": "d",
    "residential": "e",
    "unclassified": "e",
}
TOL = {"a": 0.00008, "b": 0.0001, "c": 0.00012, "d": 0.00015, "e": 0.00022}
PLACES = {"a": 5, "b": 5, "c": 4, "d": 4, "e": 4}


def line_of(element):
    return [(p["lon"], p["lat"]) for p in element.get("geometry") or [] if "lat" in p]


def relation_rings(element):
    outers = []
    for member in element.get("members") or []:
        if member.get("role") not in ("outer", ""):
            continue
        pts = [(p["lon"], p["lat"]) for p in member.get("geometry") or [] if "lat" in p]
        if len(pts) >= 4:
            outers.append(pts)
    return outers


def main():
    data = fetch()
    buckets = {key: [] for key in "abcde"}
    rivers, lakes, parks = [], [], []
    for el in data.get("elements", []):
        tags = el.get("tags") or {}
        if el.get("type") == "way" and "highway" in tags:
            kind = HIGHWAY.get(tags["highway"])
            if not kind:
                continue
            pts = rdp(line_of(el), TOL[kind])
            if len(pts) >= 2:
                buckets[kind].append(pack(pts, PLACES[kind]))
        elif el.get("type") == "way" and tags.get("waterway") in ("river", "canal"):
            pts = rdp(line_of(el), 0.00012)
            if len(pts) >= 2:
                rivers.append(pack(pts, 5))
        elif el.get("type") == "way" and tags.get("natural") == "water":
            pts = rdp(line_of(el), 0.00012)
            if ring(pts):
                lakes.append(pack(pts, 4))
        elif el.get("type") == "way" and tags.get("leisure") == "park":
            pts = rdp(line_of(el), 0.00015)
            if ring(pts):
                parks.append(pack(pts, 4))
        elif el.get("type") == "relation" and tags.get("leisure") == "park":
            for pts in relation_rings(el):
                pts = rdp(pts, 0.00018)
                if ring(pts):
                    parks.append(pack(pts, 4))
    geo = {
        "a": buckets["a"],
        "b": buckets["b"],
        "c": buckets["c"],
        "d": buckets["d"],
        "e": buckets["e"],
        "river": rivers,
        "lake": lakes,
        "park": parks,
    }
    counts = {key: len(value) for key, value in geo.items()}
    print("counts", counts)
    out = Path(__file__).resolve().parents[1] / "js" / "region.js"
    body = "export const GEO = " + json.dumps(geo, separators=(",", ":")) + ";\n"
    out.write_text(body, encoding="utf-8")
    print("wrote", out, "bytes", out.stat().st_size)


if __name__ == "__main__":
    main()
