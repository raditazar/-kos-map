"""Google Maps: search 'kost' around a point, scroll the result feed, open each credible place for details.

Runs on its own async Playwright browser in a worker thread so that listing and details can use
TABS pages at once. Places with no rating or fewer than MIN_REVIEWS reviews on the result card are
stored from the card alone (no detail page).
"""
import asyncio
import re
from concurrent.futures import ThreadPoolExecutor
from urllib.parse import quote

from playwright.async_api import Error as PlaywrightError, TimeoutError as PlaywrightTimeout

from .. import db
from ..facilities import from_text
from ..geo import haversine_m
from .base import UA, Blocked, CACHE_TTL_S, check_block, polite_sleep

MAX_DETAILS = 120
MIN_REVIEWS = 3
TABS = 3
EMIT_EVERY = 15
QUERIES = ["kost"]
_OFFLINE = "tidak dapat terhubung"

_FEED_JS = """() => [...document.querySelectorAll('div[role="feed"] a[href*="/maps/place/"]')].map(a => {
  const card = a.closest('div[jsaction]') || a.parentElement;
  return {name: a.getAttribute('aria-label'), href: a.href, text: (card && card.innerText || '').slice(0, 300)};
})"""

_DETAIL_JS = """() => {
  const q = s => document.querySelector(s);
  const phone = q('button[data-item-id^="phone:tel:"]');
  const addr = q('button[data-item-id="address"]');
  const web = q('a[data-item-id="authority"]');
  const imgs = [...document.querySelectorAll('img')].map(i => i.src)
     .filter(s => s.includes('googleusercontent') && !/=w(32|36|40|48)-/.test(s));
  const rating = q('div.F7nice');
  const main = q('div[role="main"]');
  return {
    title: q('h1') && q('h1').innerText,
    phone: phone && phone.getAttribute('data-item-id').replace('phone:tel:', ''),
    address: addr && (addr.getAttribute('aria-label') || '').replace(/^Alamat:\\s*/, '').trim(),
    website: web && web.href,
    rating: rating && rating.innerText,
    category: q('button.DkEaL') && q('button.DkEaL').innerText,
    imgs: [...new Set(imgs)].slice(0, 8),
    text: main ? main.innerText.slice(0, 6000) : ''
  };
}"""

_GENDER_RE = [("putri", r"\b(putri|wanita|female|cewek|perempuan)\b"),
              ("putra", r"\b(putra|pria|male|cowok)\b"),
              ("campur", r"\b(campur|mix|mixed|pasutri|bebas)\b")]
_KOS_RE = re.compile(r"\b(kost?|kos-kosan|indekos|coliving|co-living|residence|rumah kost|guest ?house|pondok)\b", re.I)


def guess_gender(*texts):
    t = " ".join(x for x in texts if x).lower()
    for g, pat in _GENDER_RE:
        if re.search(pat, t):
            return g
    return "unknown"


def _coords(href):
    m = re.search(r"!3d(-?[\d.]+)!4d(-?[\d.]+)", href)
    return (float(m.group(1)), float(m.group(2))) if m else (None, None)


def _place_id(href):
    m = re.search(r"!1s(0x[0-9a-f]+:0x[0-9a-f]+)", href)
    return m.group(1) if m else re.sub(r"\W", "", href.split("/place/")[1].split("/")[0])[:60]


TILE_STEP_M = 650  # Google returns ~100-120 results per search, so cover the circle with zoom-17 tiles


def _tiles(lat, lng, radius_m):
    import math
    n = max(0, math.ceil(radius_m / TILE_STEP_M))
    dlat = TILE_STEP_M / 111_320.0
    dlng = TILE_STEP_M / (111_320.0 * math.cos(math.radians(lat)))
    pts = []
    for i in range(-n, n + 1):
        for j in range(-n, n + 1):
            la, ln = lat + i * dlat, lng + j * dlng
            if haversine_m(lat, lng, la, ln) <= radius_m + TILE_STEP_M * 0.5:
                pts.append((la, ln))
    pts.sort(key=lambda p: haversine_m(lat, lng, *p))
    return pts


def _rating(txt):
    if not txt:
        return None, 0
    m = re.search(r"(\d[,.]\d)", txt)
    n = re.search(r"\(([\d.]+)\)", txt)
    return (float(m.group(1).replace(",", ".")) if m else None,
            int(n.group(1).replace(".", "")) if n else 0)


def _card_rating(txt):
    """Rating and review count from a result card, e.g. 'Kost F7\n4,8(75)\nKost · ...'."""
    m = re.search(r"(?<![\d,.])([1-5][,.]\d)\s*\(([\d.]+)\)", txt or "")
    if not m:
        return None, 0
    return float(m.group(1).replace(",", ".")), int(m.group(2).replace(".", ""))


async def _sleep(lo, hi):
    await asyncio.to_thread(polite_sleep, lo, hi)


async def _check(page):
    check_block(await page.content(), page.url)


class _Stop:
    """Shared between tabs: once one tab hits a block page, every tab stops taking work."""
    def __init__(self):
        self.err = None


PAGE_LIMIT_S = 60  # a tab that hangs longer than this on one URL is replaced
STATS = {"retry": 0, "tab_reset": 0}  # per scan, shown in the progress log


async def _guarded(ctx, pages, i, fn, *args):
    """Run fn(pages[i], *args) with a time limit. A hung tab (seen with page.content() never
    returning) is closed and replaced, and the URL is skipped (returns None)."""
    try:
        return await asyncio.wait_for(fn(pages[i], *args), PAGE_LIMIT_S)
    except (asyncio.TimeoutError, PlaywrightError) as e:
        if isinstance(e, PlaywrightError) and not pages[i].is_closed():
            return None  # e.g. navigation timeout on this URL: skip it, keep the tab
        try:
            await asyncio.wait_for(pages[i].close(), 10)
        except Exception:
            pass
        STATS["tab_reset"] += 1
        pages[i] = await ctx.new_page()
        return None


async def _list_tile(page, q, tla, tln):
    response = await page.goto(f"https://www.google.com/maps/search/{quote(q)}/@{tla},{tln},17z?hl=id",
                    wait_until="domcontentloaded")
    if response and response.status == 429:
        raise Blocked("Google Maps membatasi permintaan. Coba lagi nanti.")
    try:
        await page.wait_for_selector('div[role="feed"] a[href*="/maps/place/"]', timeout=8000)
    except Exception:
        pass
    await _check(page)
    feed = page.locator('div[role="feed"]')
    if await feed.count() == 0:
        return None
    last, flat = 0, 0
    complete = False
    for _ in range(20):
        await feed.evaluate("e => e.scrollBy(0, 4000)")
        try:
            await page.wait_for_function("""n => document.querySelectorAll('div[role=feed] a[href*="/maps/place/"]').length > n
                || /Anda telah mencapai akhir daftar|You've reached the end/.test(document.body.innerText)""",
                                         arg=last, timeout=1800, polling=150)
        except PlaywrightTimeout:
            pass
        n = await page.locator('div[role="feed"] a[href*="/maps/place/"]').count()
        end = (await page.locator("text=Anda telah mencapai akhir daftar").count()
               or await page.locator("text=You've reached the end").count())
        if end:
            complete = True
            break
        flat = flat + 1 if n <= last else 0
        if flat >= 2:  # no new results twice in a row
            break
        last = max(last, n)
    await _check(page)
    return await page.evaluate(_FEED_JS), complete


async def _detail(page, href):
    for attempt in range(3):
        response = await page.goto(href, wait_until="domcontentloaded")
        if response and response.status == 429:
            raise Blocked("Google Maps membatasi permintaan. Coba lagi nanti.")
        try:
            await page.wait_for_selector("h1", timeout=10000)
        except Exception:
            pass
        try:  # the info rows render a moment after the title
            await page.wait_for_selector('button[data-item-id="address"], div.F7nice', timeout=3000)
        except Exception:
            pass
        if attempt:
            await page.wait_for_timeout(attempt * 2000)
        await _check(page)
        d = await page.evaluate(_DETAIL_JS)
        if d.get("title") and _OFFLINE not in d["title"].lower():
            return d
        STATS["retry"] += 1
        await _sleep(2, 4)
    return None


def _card_record(kos_id, p, rating, reviews):
    return {
        "id": kos_id, "source": "gmaps",
        "name": p["name"], "gender": guess_gender(p["name"]),
        "price": None, "price_note": "harga tidak tercantum di Google Maps",
        "lat": p["lat"], "lng": p["lng"], "address": None, "area": None,
        "phone": None, "rating": rating, "reviews": reviews,
        "facilities": [], "facilities_raw": ["(hanya dari daftar Google Maps, ulasan < 3)"],
        "photos": [], "url": p["href"].split("?")[0],
        "available_room": None, "room_size": None, "description": "",
    }


def _detail_record(kos_id, p, d):
    rating, reviews = _rating(d.get("rating"))
    return {
        "id": kos_id, "source": "gmaps",
        "name": d.get("title") or p["name"], "gender": guess_gender(d.get("title"), p["name"]),
        "price": None, "price_note": "harga tidak tercantum di Google Maps",
        "lat": p["lat"], "lng": p["lng"],
        "address": d.get("address"), "area": None,
        "phone": d.get("phone"), "rating": rating, "reviews": reviews,
        "facilities": from_text(d.get("text")), "facilities_raw": ["(dari teks/ulasan Google Maps)"],
        "photos": d.get("imgs") or [], "url": p["href"].split("?")[0],
        "available_room": None, "room_size": None,
        "description": (d.get("category") or "") + (f" · {d['website']}" if d.get("website") else ""),
    }


async def _scan(lat, lng, radius_m, log, emit, check, force):
    from playwright.async_api import async_playwright

    STATS.update(retry=0, tab_reset=0)
    fresh = {} if force else db.fresh_locations("gmaps", CACHE_TTL_S)
    queue, found, details, attempted = [], {}, {}, set()
    ids, pending, selected = [], [], set()
    total = cached = failed = 0

    def collect(items):
        for item in items:
            la, ln = _coords(item["href"])
            if la is None or haversine_m(lat, lng, la, ln) > radius_m:
                continue
            key = "gmaps:" + _place_id(item["href"])
            found.setdefault(key, {**item, "lat": la, "lng": ln})

    def nearest():
        keys = [key for key, p in found.items() if _KOS_RE.search(p["name"] or "")]
        return sorted(keys, key=lambda k: haversine_m(lat, lng, found[k]["lat"], found[k]["lng"]))[:MAX_DETAILS]

    def needs_detail(key):
        rating, reviews = _card_rating(found[key].get("text"))
        return key not in fresh and rating is not None and reviews >= MIN_REVIEWS

    for la, ln in _tiles(lat, lng, radius_m):
        for q in QUERIES:
            check()
            total += 1
            key = f"{q}@{la},{ln},17z"
            items = None if force else db.cached_search(key)
            if items is None:
                queue.append((key, q, la, ln))
            else:
                collect(items)
                cached += 1
    completed = cached

    def flush():
        if pending:
            db.upsert_many(pending)
            batch = [r["id"] for r in pending]
            ids.extend(batch)
            emit(batch)
            pending.clear()

    def select():
        # Only publish after the last area fixes the nearest 120.
        candidates = nearest()
        selected.update(candidates)
        ids.extend(k for k in candidates if k in fresh)
        emit(ids.copy())
        for key in candidates:
            if key in details:
                pending.append(details[key])
            elif key not in fresh and not needs_detail(key):
                p = found[key]
                pending.append(_card_record(key, p, *_card_rating(p.get("text"))))
        flush()
        return [k for k in candidates if needs_detail(k) and k not in attempted]

    todo = None if queue else select()
    if not queue and not todo:
        log(f"Google Maps: {cached} area tersimpan", areas_cached=cached, cached=sum(k in fresh for k in ids))
        return ids

    stop = _Stop()
    async with async_playwright() as pw:
        browser = await pw.chromium.launch(headless=True)
        try:
            ctx = await browser.new_context(locale="id-ID", user_agent=UA, viewport={"width": 1280, "height": 900})
            await ctx.route("**/*", lambda route: route.abort() if route.request.resource_type in ("media", "font")
                            else route.continue_())
            pages = [await ctx.new_page() for _ in range(TABS)]
            tile_failures = 0
            detail_total = len(todo or [])
            done = 0

            async def worker(i):
                nonlocal completed, failed, tile_failures, todo, done, detail_total
                while not stop.err:
                    check()
                    if queue:
                        key, q, la, ln = queue.pop(0)
                        result = await _guarded(ctx, pages, i, _list_tile, q, la, ln)
                        if result is None:
                            failed += 1
                            tile_failures += 1
                        else:
                            items, complete = result
                            collect(items)
                            if complete and items:
                                db.cache_search(key, items)
                        completed += 1
                        log(f"Google Maps: area {completed}/{total}", stage="area", current=completed,
                            total=total, areas_cached=cached)
                        if completed == total:
                            todo = select()
                            detail_total = len(todo) + len(attempted)
                            done = len(details) + failed - tile_failures
                        await _sleep(0.6, 1.2)
                        continue
                    if todo is None:
                        # Other tabs still cover the last tiles. Hold speculative details until selection.
                        key = next((k for k in nearest() if k not in attempted and needs_detail(k)), None)
                        if not key:
                            return
                    elif todo:
                        key = todo.pop(0)
                    else:
                        return
                    attempted.add(key)
                    p = found[key]
                    d = await _guarded(ctx, pages, i, _detail, p["href"])
                    if d:
                        record = _detail_record(key, p, d)
                        if todo is None:
                            details[key] = record
                        elif key in selected:
                            pending.append(record)
                    else:
                        failed += 1
                    if todo is not None:
                        done += 1
                        if len(pending) >= EMIT_EVERY:
                            flush()
                        if done % 5 == 0 or done == detail_total:
                            log(f"Google Maps: detail {done}/{detail_total}", stage="detail", current=done,
                                total=detail_total, cached=sum(k in fresh for k in ids))
                    await _sleep(0.8, 1.6)

            async def guarded_worker(i):
                try:
                    await worker(i)
                except Exception as exc:
                    stop.err = stop.err or exc

            await asyncio.gather(*(guarded_worker(i) for i in range(TABS)))
            flush()
            if stop.err:
                raise stop.err
            if failed:
                raise RuntimeError(f"{failed} halaman tidak termuat. Hasil sebagian tersimpan.")
            return ids
        finally:
            try:
                await asyncio.wait_for(browser.close(), 15)
            except (asyncio.TimeoutError, PlaywrightError):
                pass


def scan(lat, lng, radius_m, log, emit=None, *, check=lambda: None, force=False):
    def report(msg, **fields):
        if emit:
            log(msg, **fields)
        else:
            log(msg)

    with ThreadPoolExecutor(1, thread_name_prefix="gmaps") as ex:
        return ex.submit(asyncio.run, _scan(lat, lng, radius_m, report, emit or (lambda ids: None), check, force)).result()
