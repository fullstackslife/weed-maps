import urllib.parse
import urllib.request

query = '[out:json][timeout:25];way["highway"="motorway"](39.70,-105.02,39.78,-104.94);out geom;'
urls = [
    "https://overpass.kumi.systems/api/interpreter",
    "https://overpass.private.coffee/api/interpreter",
    "https://lz4.overpass-api.de/api/interpreter",
    "https://z.overpass-api.de/api/interpreter",
    "https://overpass-api.de/api/interpreter",
]
body = urllib.parse.urlencode({"data": query}).encode()
for url in urls:
    req = urllib.request.Request(
        url,
        data=body,
        headers={
            "User-Agent": "710-map-build/1.0",
            "Accept": "application/json",
            "Content-Type": "application/x-www-form-urlencoded",
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=50) as res:
            raw = res.read(200)
            print(url, res.status, res.headers.get("content-type"), raw[:140])
    except Exception as exc:
        detail = b""
        if hasattr(exc, "read"):
            try:
                detail = exc.read(180)
            except Exception:
                pass
        print(url, type(exc).__name__, exc, detail[:160])
