import re
import urllib.request

url = "https://www2.census.gov/geo/tiger/TIGER2025/AREALM/"
req = urllib.request.Request(url, headers={"User-Agent": "710-map-build/1.0"})
html = urllib.request.urlopen(req, timeout=60).read().decode("latin1", "ignore")
hrefs = re.findall(r'href="([^"]+)"', html)
for href in hrefs:
    if href.startswith("http") or href.startswith("/main") or href.startswith("#"):
        continue
    if any(token in href for token in ("css", ".js", "img", "png")):
        continue
    if href.endswith(".zip") and ("_08" in href or "08031" in href):
        print(href)
