"""Bake Berkshires streets, water, and parks from Census TIGER/Line. Not used at runtime."""
import json
import struct
import urllib.request
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CACHE = Path(__file__).resolve().parent / "tiger"
OUT = ROOT / "js" / "region.js"
# West, south, east, north — North Adams (01247) and nearby sample shops.
BOX = (-73.28, 42.52, -72.98, 42.78)
COUNTY = "25003"  # Berkshire County, MA
STATE_AREALM = "25"
YEARS = ("2025", "2024", "2023")


def fetch(kind, name):
    CACHE.mkdir(exist_ok=True)
    dest = CACHE / f"{COUNTY}_{name}.zip"
    if dest.exists() and dest.stat().st_size > 1000:
        return dest
    for year in YEARS:
        url = f"https://www2.census.gov/geo/tiger/TIGER{year}/{kind}/tl_{year}_{COUNTY}_{name}.zip"
        try:
            print("get", url)
            req = urllib.request.Request(url, headers={"User-Agent": "710-map-build/1.0"})
            with urllib.request.urlopen(req, timeout=120) as res:
                dest.write_bytes(res.read())
            print("saved", dest, dest.stat().st_size)
            return dest
        except Exception as exc:
            print(url, type(exc).__name__, exc)
    raise SystemExit(f"could not download {name}")


def read_shp(data):
    shapes = []
    pos = 100
    total = len(data)
    while pos + 8 <= total:
        _, length = struct.unpack_from(">2i", data, pos)
        pos += 8
        nbytes = length * 2
        content = data[pos : pos + nbytes]
        pos += nbytes
        if len(content) < 4:
            shapes.append([])
            continue
        stype = struct.unpack_from("<i", content, 0)[0]
        if stype not in (3, 5) or len(content) < 44:
            shapes.append([])
            continue
        nparts, npoints = struct.unpack_from("<2i", content, 36)
        parts = list(struct.unpack_from(f"<{nparts}i", content, 44))
        pts_off = 44 + 4 * nparts
        coords = [
            struct.unpack_from("<2d", content, pts_off + i * 16)
            for i in range(npoints)
        ]
        parts.append(npoints)
        shapes.append([coords[parts[i] : parts[i + 1]] for i in range(nparts)])
    return shapes


def read_dbf(data):
    nrec, hlen, rlen = struct.unpack_from("<IHH", data, 4)
    fields = []
    pos = 32
    while pos < hlen - 1 and data[pos] != 0x0D:
        name = data[pos : pos + 11].split(b"\x00", 1)[0].decode("ascii", "ignore")
        fields.append((name, data[pos + 16]))
        pos += 32
    rows = []
    pos = hlen
    for _ in range(nrec):
        rec = data[pos : pos + rlen]
        pos += rlen
        if not rec or rec[:1] == b"*":
            rows.append({})
            continue
        vals = {}
        off = 1
        for name, flen in fields:
            vals[name] = rec[off : off + flen].decode("latin1", "ignore").strip()
            off += flen
        rows.append(vals)
    return rows


def load(zip_path):
    with zipfile.ZipFile(zip_path) as bundle:
        names = {info.filename.lower(): info.filename for info in bundle.infolist()}
        shp = next(real for low, real in names.items() if low.endswith(".shp"))
        dbf = next(real for low, real in names.items() if low.endswith(".dbf"))
        return read_shp(bundle.read(shp)), read_dbf(bundle.read(dbf))


def inside(lng, lat):
    return BOX[0] <= lng <= BOX[2] and BOX[1] <= lat <= BOX[3]


def hits(ring):
    return any(inside(lng, lat) for lng, lat in ring)


def dist2(a, b):
    return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2


def rdp(points, tol):
    if len(points) < 3:
        return points
    tol2 = tol * tol
    start, end = points[0], points[-1]
    dx, dy = end[0] - start[0], end[1] - start[1]
    mag = dx * dx + dy * dy
    far, idx = 0.0, 0
    for i, point in enumerate(points[1:-1], 1):
        if mag == 0:
            dist = dist2(point, start)
        else:
            t = max(0.0, min(1.0, ((point[0] - start[0]) * dx + (point[1] - start[1]) * dy) / mag))
            proj = (start[0] + t * dx, start[1] + t * dy)
            dist = dist2(point, proj)
        if dist > far:
            far, idx = dist, i
    if far <= tol2:
        return [start, end]
    return rdp(points[: idx + 1], tol)[:-1] + rdp(points[idx:], tol)


def span_ok(points, limit=0.22):
    lngs = [p[0] for p in points]
    lats = [p[1] for p in points]
    return max(lngs) - min(lngs) < limit and max(lats) - min(lats) < limit


def closed(points):
    return len(points) >= 4 and dist2(points[0], points[-1]) < 1e-10


def signed_area(points):
    area = 0.0
    for i in range(len(points) - 1):
        area += points[i][0] * points[i + 1][1] - points[i + 1][0] * points[i][1]
    return area / 2


def pack(points, places):
    return " ".join(f"{lng:.{places}f},{lat:.{places}f}" for lng, lat in points)


ROAD = {"S1100": "a", "S1630": "a", "S1200": "b", "S1400": "e"}


def main():
    road_shapes, road_rows = load(fetch("ROADS", "roads"))
    water_shapes, _water_rows = load(fetch("AREAWATER", "areawater"))
    park_zip = CACHE / f"{STATE_AREALM}_arealm.zip"
    if not park_zip.exists() or park_zip.stat().st_size < 1000:
        for year in YEARS:
            park_url = f"https://www2.census.gov/geo/tiger/TIGER{year}/AREALM/tl_{year}_{STATE_AREALM}_arealm.zip"
            try:
                print("get", park_url)
                req = urllib.request.Request(park_url, headers={"User-Agent": "710-map-build/1.0"})
                with urllib.request.urlopen(req, timeout=120) as res:
                    park_zip.write_bytes(res.read())
                print("saved", park_zip, park_zip.stat().st_size)
                break
            except Exception as exc:
                print(park_url, type(exc).__name__, exc)
        else:
            raise SystemExit("could not download MA arealm")
    park_shapes, park_rows = load(park_zip)
    geo = {key: [] for key in ("a", "b", "c", "d", "e", "river", "lake", "park")}
    for shape, row in zip(road_shapes, road_rows):
        kind = ROAD.get(row.get("MTFCC", ""))
        if not kind:
            continue
        for part in shape:
            if len(part) < 2 or not hits(part):
                continue
            tol = 0.00008 if kind == "a" else 0.00012 if kind == "b" else 0.0002
            pts = rdp(part, tol)
            if len(pts) >= 2:
                geo[kind].append(pack(pts, 5 if kind != "e" else 4))
    for shape in water_shapes:
        for part in shape:
            if not closed(part) or not hits(part) or not span_ok(part):
                continue
            pts = rdp(part, 0.00015)
            if closed(pts) and signed_area(pts) < 0:
                geo["lake"].append(pack(pts, 4))
    for shape, row in zip(park_shapes, park_rows):
        if not row.get("MTFCC", "").startswith("K218"):
            continue
        for part in shape:
            if not closed(part) or not hits(part) or not span_ok(part, 0.08):
                continue
            pts = rdp(part, 0.00018)
            if closed(pts) and signed_area(pts) < 0:
                geo["park"].append(pack(pts, 4))
    counts = {key: len(value) for key, value in geo.items()}
    print("counts", counts)
    body = "/* Berkshires (01247 area) streets, water, and parks. Simplified from US Census TIGER/Line. */\n"
    body += "export const GEO = " + json.dumps(geo, separators=(",", ":")) + ";\n"
    OUT.write_text(body, encoding="utf-8")
    print("wrote", OUT, OUT.stat().st_size)


if __name__ == "__main__":
    main()