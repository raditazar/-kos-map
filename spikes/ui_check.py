"""Headless UI smoke test for v3: list, detail modal, lightbox zoom, compare, export. Saves screenshots."""
import os
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

OUT = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
SCANS = [int(x) for x in (sys.argv[2] if len(sys.argv) > 2 else "2,3").split(",")]
errors = []
with sync_playwright() as p:
    b = p.chromium.launch(headless=True)
    ctx = b.new_context(viewport={"width": 1440, "height": 900}, accept_downloads=True)
    ctx.add_init_script(f"localStorage.setItem('scans', '{SCANS}'); localStorage.setItem('compare', '[]');")
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
    pg.on("console", lambda m: m.type == "error" and "Failed to load resource" not in m.text and errors.append(m.text))
    pg.goto(os.getenv("KOS_URL", "http://127.0.0.1:8000/"))
    pg.wait_for_selector("#grid .card", timeout=30000)
    time.sleep(2)
    print("title:", pg.inner_text("#resultTitle"), "|", pg.inner_text("#showMinimal"))
    print("first cards:", [pg.locator("#grid .card .badge-match").nth(i).inner_text() for i in range(3)])
    pg.screenshot(path=str(OUT / "v3_list.png"))

    n0 = pg.locator("#grid .card").count()
    pg.click("#showMinimal")
    time.sleep(0.5)
    print("show minimal:", n0, "->", pg.locator("#grid .card").count())
    pg.click("#showMinimal")

    # facility filter
    pg.click("#chipFas")
    pg.locator('#facMust input[value="ac"]').check()
    time.sleep(0.5)
    print("AC filter:", n0, "->", pg.locator("#grid .card").count(), "chip:", pg.inner_text("#chipFas"))
    pg.locator('#facMust input[value="ac"]').uncheck()
    pg.keyboard.press("Escape")
    time.sleep(0.5)

    # detail
    pg.locator("#grid .card .name").first.click()
    pg.wait_for_selector("#detailModal:not([hidden])")
    time.sleep(2)
    pg.screenshot(path=str(OUT / "v3_detail.png"))
    pg.locator("#detailModal").evaluate("e => e.scrollTop = 600")
    time.sleep(0.5)
    pg.screenshot(path=str(OUT / "v3_detail2.png"))

    # lightbox from gallery
    if pg.locator("#detailBody .gal img").count():
        pg.locator("#detailBody .gal img").first.click()
        pg.wait_for_selector("#lightbox:not([hidden])")
        time.sleep(1)
        pg.mouse.dblclick(720, 420)
        time.sleep(0.4)
        print("zoomed:", pg.locator("#lbStage.zoomed").count(), pg.get_attribute("#lbImg", "style"))
        pg.mouse.move(720, 420); pg.mouse.down(); pg.mouse.move(600, 350, steps=5); pg.mouse.up()
        pg.keyboard.press("ArrowRight")
        time.sleep(1)
        print("lb count:", pg.inner_text("#lbCount"))
        pg.mouse.wheel(0, -300)
        time.sleep(0.4)
        pg.screenshot(path=str(OUT / "v3_lightbox.png"))
        pg.keyboard.press("Escape")
    pg.keyboard.press("Escape")
    time.sleep(0.5)

    # compare 3
    for i in range(3):
        pg.locator("#grid .card [data-cmp]").nth(i).check()
        time.sleep(0.3)
    print("tray:", pg.inner_text("#compareOpen"))
    pg.click("#compareOpen")
    pg.wait_for_selector("#compareModal:not([hidden])")
    time.sleep(1.5)
    print("best cells:", pg.locator("#compareTable td.best").count())
    pg.screenshot(path=str(OUT / "v3_compare.png"))
    pg.keyboard.press("Escape")

    # Keep real shortlist notes intact during smoke tests.
    pg.route("**/api/shortlist", lambda route: route.fulfill(json={"ok": True})
             if route.request.method == "POST" else route.continue_())
    heart = pg.locator("#grid .card [data-heart]").first
    before = heart.get_attribute("aria-pressed")
    heart.click()
    pg.wait_for_function("old => document.querySelector('[data-heart]').getAttribute('aria-pressed') !== old", arg=before)
    heart.click()
    for w, h in [(1366,768), (1920,1080), (390,844)]:
        pg.set_viewport_size({"width":w, "height":h})
        assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    pg.set_viewport_size({"width":1440, "height":900})
    pg.click("#reset")
    pg.keyboard.press("/")
    assert pg.evaluate("document.activeElement.id") == "preset"
    pg.keyboard.press("Escape")
    pg.click("#collapse")
    assert not pg.is_visible("#results")
    pg.click("#collapse")
    assert pg.is_visible("#results")

    with pg.expect_download() as dl:
        pg.click("#exportBtn")
    path = OUT / "v3_export.xlsx"
    dl.value.save_as(str(path))
    print("export", path.stat().st_size, "bytes")
    # Intercept POST so a UI check never starts a live scan.
    pg.route("**/api/scan", lambda route: route.fulfill(status=400, json={"detail":"Test"}))
    pg.evaluate("map.setView([-6.22,106.83], 14, {animate:false})")
    pg.wait_for_timeout(400)
    for explicit in (False, True):
        if explicit:
            pg.click("#pickBtn")
            assert pg.is_disabled("#scanBtn")
            box = pg.locator(".office").filter(has_text="AXA").first.bounding_box()
            x, y = int(box["x"] + box["width"]/2), int(box["y"] + box["height"]/2)
        else:
            box = pg.locator("#map").bounding_box()
            x, y = int(box["x"] + 95), int(box["y"] + 145)
        target = pg.evaluate("([x,y]) => map.mouseEventToLatLng({clientX:x, clientY:y})", [x,y])
        pg.mouse.click(x,y)
        assert pg.is_enabled("#scanBtn")
        with pg.expect_request("**/api/scan") as req:
            pg.click("#scanBtn")
        params = req.value.post_data_json
        assert abs(params["lat"] - target["lat"]) < 1e-7
        assert abs(params["lng"] - target["lng"]) < 1e-7
        assert params["radius_m"] == int(pg.input_value("#radiusVal"))
        pg.wait_for_function("!document.querySelector('#scanBtn').disabled")
    b.close()
print("JS errors:", errors)

assert not errors, errors
