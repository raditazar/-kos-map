"""Geocode a few fixed places (offices, stations) via Google Maps once; output used to fill data/*.json."""
import re, sys, json
from urllib.parse import quote
from playwright.sync_api import sync_playwright

QUERIES = sys.argv[1:] or ["AXA Tower Kuningan Jakarta", "The CEO Building TB Simatupang 18C"]

with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    pg = b.new_page(locale="id-ID")
    out = {}
    for q in QUERIES:
        pg.goto(f"https://www.google.com/maps/search/{quote(q)}?hl=id", wait_until="domcontentloaded")
        pg.wait_for_timeout(4000)
        m = re.search(r"!3d(-?[\d.]+)!4d(-?[\d.]+)", pg.url)
        if not m:
            first = pg.query_selector('a[href*="/maps/place/"]')
            if first:
                m = re.search(r"!3d(-?[\d.]+)!4d(-?[\d.]+)", first.get_attribute("href"))
        out[q] = [float(m.group(1)), float(m.group(2))] if m else None
    print(json.dumps(out, indent=1))
    b.close()
